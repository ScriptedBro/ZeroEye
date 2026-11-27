#!/usr/bin/env python3
"""
ZeroEye Track 5 Analytics Generator (aligned with notebooks/04_track5_incident_triage_and_logistics.ipynb)
=========================================================================================================
Joins the official #AI4Elections synthetic datasets:
  - ml/data/polling_units_synthetic.csv (900 units)
  - ml/data/incident_reports_synthetic.csv (400 reports)
  - ml/data/logistics_deliveries_synthetic.csv (300 deliveries)

Enforces privacy-preserving aggregation (k-anonymity threshold: suppress buckets with n < 5)
and trains a GradientBoostingRegressor to quantify logistics delay drivers.
Outputs: src/lib/data/track5-insights.json
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import cross_val_predict

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "ml" / "data"
OUT_PATH = ROOT / "src" / "lib" / "data" / "track5-insights.json"

PRIVACY_K_THRESHOLD = 5


def main() -> None:
    pu_df = pd.read_csv(DATA_DIR / "polling_units_synthetic.csv")
    inc_df = pd.read_csv(DATA_DIR / "incident_reports_synthetic.csv")
    log_df = pd.read_csv(DATA_DIR / "logistics_deliveries_synthetic.csv")

    # 1. Network connectivity & accessibility gap across 900 polling units
    net_counts = pu_df["network_coverage"].value_counts().to_dict()
    total_pus = int(len(pu_df))
    offline_or_2g = int(
        pu_df["network_coverage"].isin(["none", "2G"]).sum()
    )
    inaccessible_pus = int((~pu_df["accessible_venue"]).sum())
    no_grid_power_pus = int((~pu_df["has_grid_power"]).sum())

    # 2. Incident severity summary by category (official Track 5 schema)
    cat_summary = []
    for cat, grp in inc_df.groupby("category"):
        if len(grp) < PRIVACY_K_THRESHOLD:
            continue
        cat_summary.append(
            {
                "category": str(cat),
                "count": int(len(grp)),
                "meanSeverity": round(float(grp["severity_0_4"].mean()), 2),
                "highSeverityCount": int((grp["severity_0_4"] >= 3).sum()),
                "verifiedRatePct": round(float(grp["verified"].mean() * 100), 1),
            }
        )
    cat_summary.sort(key=lambda x: (-x["meanSeverity"], -x["count"]))

    # 3. Join incidents to polling units for state-level accessibility & incident hotspots
    # Enforce k >= 5 privacy threshold per state
    joined = inc_df.merge(
        pu_df[
            [
                "pu_id",
                "zone",
                "settlement",
                "accessible_venue",
                "has_grid_power",
                "network_coverage",
                "distance_to_lga_hq_km",
            ]
        ],
        on="pu_id",
        how="left",
    )

    state_stats = []
    for state, grp in joined.groupby("state"):
        if len(grp) < PRIVACY_K_THRESHOLD:
            continue
        state_pus = pu_df[pu_df["state"] == state]
        access_gap_pct = (
            round(float((~state_pus["accessible_venue"]).mean() * 100), 1)
            if len(state_pus) > 0
            else 0.0
        )
        offline_pct = (
            round(
                float(state_pus["network_coverage"].isin(["none", "2G"]).mean() * 100),
                1,
            )
            if len(state_pus) > 0
            else 0.0
        )
        state_stats.append(
            {
                "state": str(state),
                "zone": str(grp["zone"].mode().iloc[0]) if grp["zone"].notna().any() else "Unknown",
                "incidentCount": int(len(grp)),
                "meanSeverity": round(float(grp["severity_0_4"].mean()), 2),
                "accessibilityIncidents": int(
                    (grp["category"] == "accessibility_barrier").sum()
                ),
                "inaccessibleVenuePct": access_gap_pct,
                "lowConnectivityPct": offline_pct,
            }
        )
    state_stats.sort(key=lambda x: (-x["inaccessibleVenuePct"], -x["meanSeverity"]))

    # 4. Logistics transit delay model (GradientBoostingRegressor from Track 5 notebook 04)
    X_log = pd.get_dummies(
        log_df[["distance_km", "settlement", "vehicle", "dispatch_hour"]],
        drop_first=True,
    )
    y_log = log_df["transit_hours"].astype(float)
    gbr = GradientBoostingRegressor(random_state=0)
    cv_preds = cross_val_predict(gbr, X_log, y_log, cv=5)
    gbr_r2 = round(float(r2_score(y_log, cv_preds)), 3)
    gbr_mae = round(float(mean_absolute_error(y_log, cv_preds)), 3)

    gbr.fit(X_log, y_log)
    feature_importances = sorted(
        [
            {"feature": str(col), "importance": round(float(imp), 3)}
            for col, imp in zip(X_log.columns, gbr.feature_importances_)
        ],
        key=lambda x: -x["importance"],
    )

    settlement_transit = []
    for settlement, grp in log_df.groupby("settlement"):
        settlement_transit.append(
            {
                "settlement": str(settlement),
                "deliveries": int(len(grp)),
                "meanTransitHours": round(float(grp["transit_hours"].mean()), 2),
                "p90TransitHours": round(float(np.percentile(grp["transit_hours"], 90)), 2),
                "incompleteMaterialsPct": round(
                    float((~grp["materials_complete"]).mean() * 100), 1
                ),
            }
        )

    payload = {
        "source": "Official #AI4Elections Track 5 Synthetic Starter Data Pack (CC BY 4.0)",
        "privacySuppressionThresholdK": PRIVACY_K_THRESHOLD,
        "pollingUnitsOverview": {
            "totalUnits": total_pus,
            "offlineOr2gUnits": offline_or_2g,
            "offlineOr2gPct": round((offline_or_2g / total_pus) * 100, 1),
            "inaccessibleVenues": inaccessible_pus,
            "inaccessibleVenuePct": round((inaccessible_pus / total_pus) * 100, 1),
            "noGridPowerUnits": no_grid_power_pus,
            "noGridPowerPct": round((no_grid_power_pus / total_pus) * 100, 1),
            "networkBreakdown": {str(k): int(v) for k, v in net_counts.items()},
        },
        "incidentCategorySeverity": cat_summary,
        "stateAccessibilityAndRisk": state_stats[:12],
        "logisticsModel": {
            "modelType": "GradientBoostingRegressor (5-fold CV)",
            "deliveriesEvaluated": int(len(log_df)),
            "cvR2": gbr_r2,
            "cvMaeHours": gbr_mae,
            "featureImportances": feature_importances,
            "bySettlement": settlement_transit,
        },
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"=== Track 5 Insights generated: {OUT_PATH} ===")
    print(f"  Offline/2G polling units: {offline_or_2g}/{total_pus} ({payload['pollingUnitsOverview']['offlineOr2gPct']}%)")
    print(f"  Inaccessible venues:      {inaccessible_pus}/{total_pus} ({payload['pollingUnitsOverview']['inaccessibleVenuePct']}%)")
    print(f"  Logistics GBR 5-fold CV:  R2={gbr_r2}, MAE={gbr_mae}h")


if __name__ == "__main__":
    main()
