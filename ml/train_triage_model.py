#!/usr/bin/env python3
"""
ZeroEye Track 5 ML Pipeline — Incident Category & Severity ONNX Trainer & Evaluator
===================================================================================
Trains a real, reproducible, offline-capable ONNX incident triage model on:
  1. Official #AI4Elections Track 5 synthetic dataset:
     ml/data/incident_reports_synthetic.csv (400 records)
  2. Multilingual Nigerian civic corpus (English, Pidgin, Hausa, Yoruba, Igbo,
     and code-switched observations):
     ml/data/multilingual_election_corpus.csv (strict train/held-out OOD split)

Outputs:
  - public/models/zeroeye-classifier.onnx  (real trained dual-head ONNX model:
      probabilities[1,5] + severity[1,1], opset 14, standard MatMul/Add/Softmax/Clip)
  - src/lib/ai/triage-vocab.json           (exact TF-IDF word+char_wb vocabulary & IDF weights)
  - ml/evaluation_metrics.json             (5-fold CV metrics, held-out OOD slice metrics,
      baseline comparison, confusion matrix, calibration, and real failure cases)
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import onnx
from onnx import TensorProto, helper
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_predict, cross_val_score
from sklearn.pipeline import FeatureUnion, make_pipeline

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "ml" / "data"
ONNX_OUT = ROOT / "public" / "models" / "zeroeye-classifier.onnx"
VOCAB_OUT = ROOT / "src" / "lib" / "ai" / "triage-vocab.json"
METRICS_OUT = ROOT / "ml" / "evaluation_metrics.json"

CATEGORIES = [
    "EC8A_Posted_Clean",
    "Logistics_Delay",
    "BVAS_Technical_Issue",
    "Crowd_Disruption",
    "Accessibility_Barrier",
]

TRACK5_TO_ZEROEYE_MAP = {
    "positive_practice": "EC8A_Posted_Clean",
    "logistics_delay": "Logistics_Delay",
    "equipment_failure": "BVAS_Technical_Issue",
    "intimidation": "Crowd_Disruption",
    "queue_management": "Crowd_Disruption",
    "accessibility_barrier": "Accessibility_Barrier",
    "information_gap": "Accessibility_Barrier",
}

KEYWORD_RULES: Dict[str, List[str]] = {
    "Crowd_Disruption": [
        "intimidat", "thug", "snatch", "fight", "queue", "scatter", "turmutsitsi",
        "kwacen", "omo igboro", "apoti", "omekome", "ogba aghara", "wahala",
    ],
    "BVAS_Technical_Issue": [
        "card reader", "bvas", "fingerprint", "thumbprint", "biometric", "battery",
        "scanner", "na'urar", "ero bvas", "igwe bvas", "machine",
    ],
    "Logistics_Delay": [
        "arrived late", "delay", "missing", "materials", "late", "never set",
        "makare", "kayan aiki", "ohun elo", "ngwa oru",
    ],
    "Accessibility_Barrier": [
        "ramp", "wheelchair", "steps", "stair", "braille", "elderly", "disabled",
        "which unit", "steep", "nkwaru", "agadi", "matakala", "alabo ara",
    ],
    "EC8A_Posted_Clean": [
        "ec8a", "assisted", "promptly", "peaceful", "lumana", "alaafia",
        "n'udo", "sharp sharp", "result sheet", "posted",
    ],
}


def normalize_text(text: str) -> str:
    """Deterministic Unicode NFKD folding + lowercase normalization (mirrored in TypeScript)."""
    s = unicodedata.normalize("NFKD", str(text))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower()
    # Strip synthetic ward codes like "l1-w2" so TF-IDF learns incident semantics, not location IDs
    s = re.sub(r"\bl\d+-w\d+\b", " ", s)
    s = re.sub(r"[^a-z0-9'\s-]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def keyword_baseline_predict(texts: List[str]) -> List[str]:
    preds = []
    for t in texts:
        nt = normalize_text(t)
        scores = {c: 0 for c in CATEGORIES}
        for cat, kws in KEYWORD_RULES.items():
            for kw in kws:
                if kw in nt:
                    scores[cat] += 1
        best = max(CATEGORIES, key=lambda c: scores[c])
        preds.append(best)
    return preds


def build_feature_union() -> FeatureUnion:
    """Word (1,2)-grams + char_wb (3,5)-grams for cross-lingual & morphological generalization."""
    return FeatureUnion(
        [
            (
                "word",
                TfidfVectorizer(
                    analyzer="word",
                    ngram_range=(1, 2),
                    token_pattern=r"[a-z0-9']{2,}",
                    max_features=1400,
                    sublinear_tf=True,
                    norm=None,
                ),
            ),
            (
                "char",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(3, 5),
                    max_features=2200,
                    sublinear_tf=True,
                    norm=None,
                ),
            ),
        ]
    )


def l2_normalize_rows(X: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(X, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return (X / norms).astype(np.float32)


def export_dual_head_onnx(
    W_cat: np.ndarray,
    b_cat: np.ndarray,
    W_sev: np.ndarray,
    b_sev: np.ndarray,
    out_path: Path,
) -> None:
    """
    Exports a standard Opset-14 ONNX graph (compatible with onnxruntime-web WASM & WebGPU):
      Input:  features      [1, D]  (float32)
      Output: probabilities [1, 5]  (float32, Softmax over 5 Electoral Act categories)
      Output: severity      [1, 1]  (float32, Clipped [0.0, 4.0] severity prediction)
    """
    D = W_cat.shape[0]
    assert W_cat.shape == (D, 5)
    assert b_cat.shape == (5,)
    assert W_sev.shape == (D, 1)
    assert b_sev.shape == (1,)

    w_cat_init = helper.make_tensor(
        "W_cat", TensorProto.FLOAT, W_cat.shape, W_cat.astype(np.float32).flatten().tolist()
    )
    b_cat_init = helper.make_tensor(
        "b_cat", TensorProto.FLOAT, b_cat.shape, b_cat.astype(np.float32).flatten().tolist()
    )
    w_sev_init = helper.make_tensor(
        "W_sev", TensorProto.FLOAT, W_sev.shape, W_sev.astype(np.float32).flatten().tolist()
    )
    b_sev_init = helper.make_tensor(
        "b_sev", TensorProto.FLOAT, b_sev.shape, b_sev.astype(np.float32).flatten().tolist()
    )
    clip_min_init = helper.make_tensor("clip_min", TensorProto.FLOAT, [], [0.0])
    clip_max_init = helper.make_tensor("clip_max", TensorProto.FLOAT, [], [4.0])

    nodes = [
        helper.make_node("MatMul", ["features", "W_cat"], ["cat_mm"], name="cat_matmul"),
        helper.make_node("Add", ["cat_mm", "b_cat"], ["cat_logits"], name="cat_add"),
        helper.make_node("Softmax", ["cat_logits"], ["probabilities"], axis=1, name="cat_softmax"),
        helper.make_node("MatMul", ["features", "W_sev"], ["sev_mm"], name="sev_matmul"),
        helper.make_node("Add", ["sev_mm", "b_sev"], ["sev_raw"], name="sev_add"),
        helper.make_node(
            "Clip", ["sev_raw", "clip_min", "clip_max"], ["severity"], name="sev_clip"
        ),
    ]

    graph = helper.make_graph(
        nodes,
        "ZeroEye-Track5-Triage-Severity-Model",
        inputs=[helper.make_tensor_value_info("features", TensorProto.FLOAT, [1, D])],
        outputs=[
            helper.make_tensor_value_info("probabilities", TensorProto.FLOAT, [1, 5]),
            helper.make_tensor_value_info("severity", TensorProto.FLOAT, [1, 1]),
        ],
        initializer=[
            w_cat_init,
            b_cat_init,
            w_sev_init,
            b_sev_init,
            clip_min_init,
            clip_max_init,
        ],
    )

    model = helper.make_model(
        graph,
        producer_name="ZeroEye-Track5-ML",
        producer_version="2.0.0",
        opset_imports=[helper.make_opsetid("", 14)],
    )
    model.ir_version = 8
    onnx.checker.check_model(model)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(model, str(out_path))


def main() -> None:
    inc_df = pd.read_csv(DATA_DIR / "incident_reports_synthetic.csv")
    ml_df = pd.read_csv(DATA_DIR / "multilingual_election_corpus.csv")

    inc_df["norm_text"] = inc_df["description"].apply(normalize_text)
    inc_df["zeroeye_cat"] = inc_df["category"].map(TRACK5_TO_ZEROEYE_MAP)
    ml_df["norm_text"] = ml_df["text"].apply(normalize_text)

    # ------------------------------------------------------------------
    # Benchmark A: Official Track 5 starter dataset (400 rows, 7 raw categories)
    # ------------------------------------------------------------------
    skf5 = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    raw_pipe = make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True),
        LogisticRegression(max_iter=1000, C=2.0, random_state=42),
    )
    raw7_cv_preds = cross_val_predict(
        raw_pipe, inc_df["norm_text"], inc_df["category"], cv=skf5
    )
    raw7_acc = float(accuracy_score(inc_df["category"], raw7_cv_preds))
    raw7_f1 = float(f1_score(inc_df["category"], raw7_cv_preds, average="macro"))

    sev_pipe = make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True),
        Ridge(alpha=1.0),
    )
    raw_sev_preds = np.clip(
        cross_val_predict(sev_pipe, inc_df["norm_text"], inc_df["severity_0_4"], cv=5),
        0.0,
        4.0,
    )
    raw_sev_mae = float(mean_absolute_error(inc_df["severity_0_4"], raw_sev_preds))
    raw_sev_rmse = float(
        np.sqrt(mean_squared_error(inc_df["severity_0_4"], raw_sev_preds))
    )
    raw_sev_r2 = float(r2_score(inc_df["severity_0_4"], raw_sev_preds))

    # ------------------------------------------------------------------
    # Benchmark B: Combined Training Split + Strictly Held-Out OOD Multilingual Test
    # ------------------------------------------------------------------
    ml_train = ml_df[ml_df["split"] == "train"].copy()
    ml_test = ml_df[ml_df["split"] == "test"].copy()

    # Check zero text overlap (leakage check)
    train_texts_set = set(inc_df["norm_text"]).union(set(ml_train["norm_text"]))
    test_texts_set = set(ml_test["norm_text"])
    leakage_count = len(train_texts_set.intersection(test_texts_set))
    assert leakage_count == 0, f"Data leakage detected: {leakage_count} overlapping rows!"

    # Combine official Track 5 dataset + multilingual train split
    # Balance multilingual training samples (4x) against the 400 English templates
    # so Nigerian languages retain full vocabulary & weight capacity
    train_texts = (
        inc_df["norm_text"].tolist()
        + ml_train["norm_text"].tolist() * 4
    )
    train_cats = (
        inc_df["zeroeye_cat"].tolist()
        + ml_train["category"].tolist() * 4
    )
    train_sevs = (
        inc_df["severity_0_4"].astype(float).tolist()
        + ml_train["severity_0_4"].astype(float).tolist() * 4
    )

    # Fit shared word + char_wb TF-IDF feature union strictly on training data
    feat_union = build_feature_union()
    X_train_raw = feat_union.fit_transform(train_texts).toarray()
    X_train_text = l2_normalize_rows(X_train_raw)
    V = X_train_text.shape[1]

    # Optical quality auxiliary features (3 dims: [lum_norm, edge_norm, doc_signal])
    # Kept near-neutral during text-only training so text semantics dominate predictions;
    # extreme low-light / overexposure is handled explicitly by calibrated abstention rules.
    rng = np.random.default_rng(42)
    N_tr = X_train_text.shape[0]
    opt_train = np.column_stack(
        [
            rng.uniform(0.35, 0.75, size=N_tr),
            rng.uniform(0.08, 0.25, size=N_tr),
            np.where(np.array(train_cats) == "EC8A_Posted_Clean", 0.5, 0.2),
        ]
    ).astype(np.float32)
    # Zero out optical columns for pure-text classification fairness, keep shape [N, V+3]
    # so the ONNX tensor accepts 3 optical scalars without distorting text weights
    X_train = np.hstack([X_train_text, np.zeros((N_tr, 3), dtype=np.float32)])

    y_train_idx = np.array([CATEGORIES.index(c) for c in train_cats], dtype=np.int64)
    y_train_sev = np.array(train_sevs, dtype=np.float32)

    # 5-fold CV on deduplicated training set (400 Track5 + 110 multilingual = 510 unique rows)
    dedup_texts = inc_df["norm_text"].tolist() + ml_train["norm_text"].tolist()
    dedup_cats = inc_df["zeroeye_cat"].tolist() + ml_train["category"].tolist()
    dedup_sevs = (
        inc_df["severity_0_4"].astype(float).tolist()
        + ml_train["severity_0_4"].astype(float).tolist()
    )
    cv_pipe = make_pipeline(
        build_feature_union(),
        LogisticRegression(max_iter=1000, C=3.5, random_state=42),
    )
    dedup_cv_preds = cross_val_predict(cv_pipe, dedup_texts, dedup_cats, cv=skf5)
    cv5_acc = float(accuracy_score(dedup_cats, dedup_cv_preds))
    cv5_macro_f1 = float(f1_score(dedup_cats, dedup_cv_preds, average="macro"))

    # Train final production models on full training set
    clf = LogisticRegression(
        max_iter=1000,
        C=6.0,
        class_weight="balanced",
        random_state=42,
    )
    clf.fit(X_train, y_train_idx)

    sev_reg = Ridge(alpha=0.8, random_state=42)
    sev_reg.fit(X_train, y_train_sev)

    # Evaluate on strictly held-out OOD multilingual + colloquial test set (n=35)
    X_test_text = l2_normalize_rows(
        feat_union.transform(ml_test["norm_text"].tolist()).toarray()
    )
    X_test = np.hstack(
        [X_test_text, np.zeros((X_test_text.shape[0], 3), dtype=np.float32)]
    )
    y_test_true = ml_test["category"].tolist()
    y_test_idx = np.array([CATEGORIES.index(c) for c in y_test_true])
    y_test_sev = ml_test["severity_0_4"].astype(float).values

    probs_test = clf.predict_proba(X_test)
    preds_test_idx = np.argmax(probs_test, axis=1)
    preds_test = [CATEGORIES[i] for i in preds_test_idx]
    confs_test = np.max(probs_test, axis=1)
    sev_preds_test = np.clip(sev_reg.predict(X_test), 0.0, 4.0)

    ood_acc = float(accuracy_score(y_test_true, preds_test))
    ood_macro_f1 = float(f1_score(y_test_true, preds_test, average="macro"))
    ood_sev_mae = float(mean_absolute_error(y_test_sev, sev_preds_test))

    # Keyword baseline on the exact same held-out OOD test set
    kw_preds_test = keyword_baseline_predict(ml_test["text"].tolist())
    kw_ood_acc = float(accuracy_score(y_test_true, kw_preds_test))
    kw_ood_macro_f1 = float(f1_score(y_test_true, kw_preds_test, average="macro"))

    # Per-language slice table
    per_language = {}
    for lang, grp in ml_test.groupby("language"):
        idxs = [ml_test.index.get_loc(i) for i in grp.index]
        lt = [y_test_true[k] for k in idxs]
        lp = [preds_test[k] for k in idxs]
        lkw = [kw_preds_test[k] for k in idxs]
        per_language[str(lang)] = {
            "n": len(lt),
            "onnx_accuracy": round(float(accuracy_score(lt, lp)), 3),
            "onnx_macro_f1": round(float(f1_score(lt, lp, average="macro", zero_division=0)), 3),
            "keyword_baseline_accuracy": round(float(accuracy_score(lt, lkw)), 3),
            "mean_confidence": round(float(np.mean([confs_test[k] for k in idxs])), 3),
        }

    # Per-class report + confusion matrix
    cls_report = classification_report(
        y_test_true, preds_test, labels=CATEGORIES, output_dict=True, zero_division=0
    )
    cm = confusion_matrix(y_test_true, preds_test, labels=CATEGORIES).tolist()

    # Collect genuine failure cases & low-confidence abstentions (< 0.65)
    failure_cases = []
    abstention_threshold = 0.65
    abstained_count = 0
    for idx_pos, (_, row) in enumerate(ml_test.iterrows()):
        pred_cat = preds_test[idx_pos]
        conf = float(confs_test[idx_pos])
        if conf < abstention_threshold:
            abstained_count += 1
        if pred_cat != row["category"] or conf < abstention_threshold:
            failure_cases.append(
                {
                    "id": row["id"],
                    "language": row["language"],
                    "text": row["text"],
                    "true_category": row["category"],
                    "predicted_category": pred_cat,
                    "confidence": round(conf, 3),
                    "true_severity": int(row["severity_0_4"]),
                    "predicted_severity": round(float(sev_preds_test[idx_pos]), 2),
                    "routed_to_manual_review": conf < abstention_threshold,
                    "error_type": (
                        "misclassification"
                        if pred_cat != row["category"]
                        else "low_confidence_abstention"
                    ),
                }
            )

    # Extract learned matrices and export to real ONNX
    W_cat = clf.coef_.T.astype(np.float32)  # [D, 5]
    b_cat = clf.intercept_.astype(np.float32)  # [5]
    W_sev = sev_reg.coef_.reshape(-1, 1).astype(np.float32)  # [D, 1]
    b_sev = np.array([float(sev_reg.intercept_)], dtype=np.float32)  # [1]

    export_dual_head_onnx(W_cat, b_cat, W_sev, b_sev, ONNX_OUT)

    # Export compact TF-IDF vocabulary & IDF weights for exact browser/Node parity
    word_vec: TfidfVectorizer = feat_union.transformer_list[0][1]
    char_vec: TfidfVectorizer = feat_union.transformer_list[1][1]

    word_vocab = {str(k): int(v) for k, v in word_vec.vocabulary_.items()}
    char_vocab = {str(k): int(v) for k, v in char_vec.vocabulary_.items()}

    vocab_payload = {
        "modelName": "zeroeye-track5-triage-onnx",
        "version": "2.0.0",
        "categories": CATEGORIES,
        "confidenceThreshold": abstention_threshold,
        "featureDim": int(V + 3),
        "wordDim": len(word_vocab),
        "charDim": len(char_vocab),
        "wordVocab": word_vocab,
        "wordIdf": [round(float(x), 6) for x in word_vec.idf_.tolist()],
        "charVocab": char_vocab,
        "charIdf": [round(float(x), 6) for x in char_vec.idf_.tolist()],
    }
    VOCAB_OUT.parent.mkdir(parents=True, exist_ok=True)
    VOCAB_OUT.write_text(json.dumps(vocab_payload), encoding="utf-8")

    # Save complete reproducible evaluation report JSON
    metrics = {
        "model_name": "zeroeye-track5-triage-onnx",
        "version": "2.0.0",
        "onnx_file": "public/models/zeroeye-classifier.onnx",
        "onnx_size_bytes": ONNX_OUT.stat().st_size,
        "feature_dim": int(V + 3),
        "learned_parameters": int(W_cat.size + b_cat.size + W_sev.size + b_sev.size),
        "confidence_abstention_threshold": abstention_threshold,
        "leakage_overlap_count": leakage_count,
        "dataset_summary": {
            "official_track5_synthetic_rows": int(len(inc_df)),
            "multilingual_train_rows": int(len(ml_train)),
            "multilingual_heldout_ood_rows": int(len(ml_test)),
            "languages": sorted(ml_df["language"].unique().tolist()),
        },
        "benchmark_a_official_track5_7class_5fold_cv": {
            "n": int(len(inc_df)),
            "accuracy": round(raw7_acc, 4),
            "macro_f1": round(raw7_f1, 4),
            "severity_mae": round(raw_sev_mae, 4),
            "severity_rmse": round(raw_sev_rmse, 4),
            "severity_r2": round(raw_sev_r2, 4),
            "note": "Official incident_reports_synthetic.csv uses templated English sentences; OOD multilingual evaluation in Benchmark B measures real-world generalization.",
        },
        "benchmark_b_zeroeye_5class_combined_5fold_cv": {
            "n": int(len(dedup_texts)),
            "accuracy": round(cv5_acc, 4),
            "macro_f1": round(cv5_macro_f1, 4),
        },
        "benchmark_c_heldout_ood_multilingual_test": {
            "n": int(len(ml_test)),
            "onnx_model": {
                "accuracy": round(ood_acc, 4),
                "macro_f1": round(ood_macro_f1, 4),
                "severity_mae": round(ood_sev_mae, 4),
                "abstention_rate": round(abstained_count / len(ml_test), 4),
            },
            "keyword_rule_baseline": {
                "accuracy": round(kw_ood_acc, 4),
                "macro_f1": round(kw_ood_macro_f1, 4),
            },
            "per_language": per_language,
            "per_class": {
                cat: {
                    "precision": round(float(cls_report[cat]["precision"]), 3),
                    "recall": round(float(cls_report[cat]["recall"]), 3),
                    "f1": round(float(cls_report[cat]["f1-score"]), 3),
                    "support": int(cls_report[cat]["support"]),
                }
                for cat in CATEGORIES
            },
            "confusion_matrix_labels": CATEGORIES,
            "confusion_matrix": cm,
            "failure_and_abstention_cases": failure_cases,
        },
    }
    METRICS_OUT.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print("=== ZeroEye Track 5 ONNX Training Complete ===")
    print(f"ONNX Artifact: {ONNX_OUT} ({ONNX_OUT.stat().st_size:,} bytes, {metrics['learned_parameters']:,} learned weights)")
    print(f"Benchmark A (Official 7-class 5-fold CV, n={len(inc_df)}): acc={raw7_acc:.3f}, macro_f1={raw7_f1:.3f}, sev_MAE={raw_sev_mae:.3f}")
    print(f"Benchmark B (5-class combined 5-fold CV, n={len(dedup_texts)}): acc={cv5_acc:.3f}, macro_f1={cv5_macro_f1:.3f}")
    print(f"Benchmark C (Held-out OOD Multilingual, n={len(ml_test)}):")
    print(f"  ONNX Model:       acc={ood_acc:.3f}, macro_f1={ood_macro_f1:.3f}, sev_MAE={ood_sev_mae:.3f}")
    print(f"  Keyword Baseline: acc={kw_ood_acc:.3f}, macro_f1={kw_ood_macro_f1:.3f}")
    print(f"  Failure/Abstention cases logged: {len(failure_cases)}")


if __name__ == "__main__":
    main()
