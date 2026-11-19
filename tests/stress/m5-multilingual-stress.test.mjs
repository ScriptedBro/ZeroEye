/**
 * Milestone 5 Feature 24 Empirical Challenge Suite — Challenger M5_1
 *
 * Exhaustive Empirical Stress Testing for Multilingual NLP & Edge AI Processing
 * Supporting:
 * - Feature 24: Multilingual Edge AI Processing (English, Nigerian Pidgin, Hausa, Yoruba, Igbo)
 * - Feature 23 & 25 Integration: Edge AI Optical & Speech Triage with Device Gating
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § R4
 * - PROJECT.md § Feature Inventory (Item 24) & Interface Contract 5
 * - worker_m5/handoff.md
 * - challenger_m5_1/DISPATCH.md
 *
 * Verification Categories:
 * 1. Full 5-Language Coverage & Multi-Scenario Voice/Text Transcripts
 * 2. Code-Switching Detection & Translation Handling (Pidgin, Yoruba, Hausa, Igbo + English)
 * 3. Diacritic Variations & Non-Diacritic Orthographic Stress (Yoruba, Igbo, Hausa Boko, NFC/NFD)
 * 4. Incident Categorization Accuracy & Concept Mapping (Ballot Snatching, BVAS, Violence, Peaceful, Logistics, Access)
 * 5. Translation Quality, Safe Fallbacks & UTF-8 Byte Integrity Preservation (Merkle Leaf 3 Preimage Binding)
 * 6. Edge VLM Optical & Speech Triage Integration (Hardware Gating, Calibrated Confidence, Timeout Guardrails)
 * 7. Boundary, Extreme Robustness, Adversarial Inputs & Foreign Language Fallback
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import ts from "typescript";

import {
  SUPPORTED_LANGUAGES,
  MULTILINGUAL_TEST_SAMPLES,
  validateEdgeAiTriageContract,
  evaluateDeviceCapabilityGating,
} from "../e2e/helpers/model-test-utils.mjs";

const ROOT = process.cwd();
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ze-m5-stress-"));

let nlp;
let vlm;
let pollingUnits;

function sha256Hex(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

before(async () => {
  // Transpile polling-units.ts
  const puSrc = fs.readFileSync(path.join(ROOT, "src/lib/data/polling-units.ts"), "utf-8");
  const puTranspiled = ts.transpileModule(puSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  fs.writeFileSync(path.join(TMP_DIR, "polling-units.mjs"), puTranspiled.outputText);

  // Transpile multilingual-nlp.ts
  const nlpSrc = fs.readFileSync(path.join(ROOT, "src/lib/ai/multilingual-nlp.ts"), "utf-8");
  const nlpTranspiled = ts.transpileModule(nlpSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const nlpCode = nlpTranspiled.outputText.replace(/@\/lib\/data\/polling-units/g, "./polling-units.mjs");
  fs.writeFileSync(path.join(TMP_DIR, "multilingual-nlp.mjs"), nlpCode);

  // Transpile edge-vlm-pii.ts
  const vlmSrc = fs.readFileSync(path.join(ROOT, "src/lib/ai/edge-vlm-pii.ts"), "utf-8");
  const vlmTranspiled = ts.transpileModule(vlmSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const vlmCode = vlmTranspiled.outputText
    .replace(/@\/lib\/data\/polling-units/g, "./polling-units.mjs")
    .replace(/@\/lib\/ai\/multilingual-nlp/g, "./multilingual-nlp.mjs");
  fs.writeFileSync(path.join(TMP_DIR, "edge-vlm-pii.mjs"), vlmCode);

  // Dynamically import modules
  pollingUnits = await import(path.join(TMP_DIR, "polling-units.mjs"));
  nlp = await import(path.join(TMP_DIR, "multilingual-nlp.mjs"));
  vlm = await import(path.join(TMP_DIR, "edge-vlm-pii.mjs"));
});

after(() => {
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {}
});

// =========================================================================
// SECTION 1: Full 5-Language Coverage & Multi-Scenario Transcripts
// =========================================================================
describe("Suite 1: Language Coverage Across All 5 Nigerian Languages", () => {
  test("LANG.01: System strictly exports the 5 canonical Nigerian election languages", () => {
    assert.deepEqual(nlp.SUPPORTED_LANGUAGES, [
      "English",
      "Nigerian Pidgin",
      "Hausa",
      "Yoruba",
      "Igbo",
    ]);
  });

  test("LANG.02: English field observations are correctly detected and verified", () => {
    const englishSamples = [
      "Results sheet EC8A posted on wall at 4:30pm with accredited party agents observing.",
      "Sensitive electoral materials delayed by INEC officials at polling unit 024.",
      "BVAS fingerprint authentication failed repeatedly for elderly voters.",
      "Thugs disrupted the voting queue and attempted to snatch the ballot box.",
      "Disabled and elderly voters cannot access polling unit due to high stairs.",
    ];

    for (const text of englishSamples) {
      const det = nlp.detectLanguage(text);
      assert.equal(det.language, "English", `Failed to detect English for: "${text}"`);
      assert.ok(det.confidence >= 0.65, `Confidence too low (${det.confidence})`);
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("english_")), `Missing english markers`);
    }
  });

  test("LANG.03: Nigerian Pidgin transcripts are recognized across diverse phrasings", () => {
    const pidginSamples = [
      "INEC officials just dey arrive polling unit around 12:30pm, materials never set.",
      "BVAS machine dey work sharp sharp, nobody dey make trouble for here.",
      "Machine no gree capture fingerprint, people don dey shout for line.",
      "Some boys come scatter the place, dem wan carry ballot box run.",
      "Wetin dey happen na say elderly people no fit enter because of high step.",
    ];

    for (const text of pidginSamples) {
      const det = nlp.detectLanguage(text);
      assert.equal(det.language, "Nigerian Pidgin", `Failed to detect Pidgin for: "${text}"`);
      assert.ok(det.confidence >= 0.65);
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("pidgin_")), `Missing pidgin markers`);
    }
  });

  test("LANG.04: Hausa observations are recognized with orthographic and lexical markers", () => {
    const hausaSamples = [
      "Na'urar BVAS ta ki yin aiki domin tantance yatsun masu zabe a wannan runfa.",
      "Akwatin zabe ya fadi sakamakon turmutsitsi da kwacen akwatin a rumfar zabe.",
      "Jami'an zabe sun iso da dukkan kayan aiki a Sabon Gari da karfe takwas.",
      "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana.",
      "Masu bukata ta musamman ba za su iya shiga rumfar zabe ba saboda babu hanya.",
    ];

    for (const text of hausaSamples) {
      const det = nlp.detectLanguage(text);
      assert.equal(det.language, "Hausa", `Failed to detect Hausa for: "${text}"`);
      assert.ok(det.confidence >= 0.65);
      assert.ok(
        det.detectedMarkers.some((m) => m.startsWith("hausa_")),
        `Missing hausa markers for: "${text}"`
      );
    }
  });

  test("LANG.05: Yoruba observations are recognized with diacritics and vocabulary", () => {
    const yorubaSamples = [
      "Àwọn ọmọ ìgboro dé láti gbé àpótí ìbò ṣùgbọ́n ọlọ́pàá dá wọn dúró.",
      "Awọn ọlọ́pàá ti dé sí ibi ìbò náà láti pèsè ààbò fún gbogbo ènìyàn.",
      "Awọn oṣiṣẹ idibo de si ibudo idibo 024 pẹlu gbogbo awọn ohun elo.",
      "Awon omo igboro de, won fe gbe apoti ibo sugbon olopaa da won duro.",
      "Ẹ̀rọ BVAS kọ̀ láti gba ìka àwọn olùdìbò, ko si sise daadaa.",
    ];

    for (const text of yorubaSamples) {
      const det = nlp.detectLanguage(text);
      assert.equal(det.language, "Yoruba", `Failed to detect Yoruba for: "${text}"`);
      assert.ok(det.confidence >= 0.65);
      assert.ok(
        det.detectedMarkers.some((m) => m.startsWith("yoruba_")),
        `Missing yoruba markers for: "${text}"`
      );
    }
  });

  test("LANG.06: Igbo observations are recognized with sub-dot diacritics and vocabulary", () => {
    const igboSamples = [
      "Ndị agadi na ndị nwere nkwarụ enweghị ike ịbanye ebe a na-atụ vootu n'ihi steepụ.",
      "Ndị ọrụ nhazi ntuli aka rutere n'oge, ndị mmadụ na-eme ntuli aka n'udo.",
      "Ọnụ ọgụgụ ndị bịara ịtụ vootu dị ukwuu na ngalaba a.",
      "Ndi agadi na ndi nwere nkwaru enweghi ike ibanye ebe a na-atu vootu n'ihi steepu.",
      "Igwe BVAS akwụsịla ịmata mkpịsị aka ndị na-atụ vootu.",
    ];

    for (const text of igboSamples) {
      const det = nlp.detectLanguage(text);
      assert.equal(det.language, "Igbo", `Failed to detect Igbo for: "${text}"`);
      assert.ok(det.confidence >= 0.65);
      assert.ok(
        det.detectedMarkers.some((m) => m.startsWith("igbo_")),
        `Missing igbo markers for: "${text}"`
      );
    }
  });
});

// =========================================================================
// SECTION 2: Code-Switching Detection & Translation Handling
// =========================================================================
describe("Suite 2: Code-Switching Between English and Nigerian Languages", () => {
  test("CS.01: Nigerian Pidgin and English code-switching triggers isCodeSwitched flag", () => {
    const codeSwitchedTexts = [
      "The polling unit opened well but INEC materials don delay small.",
      "The presiding officer verified accredited party agents but BVAS machine dey work sharp sharp.",
      "Voters were peaceful until some boys come scatter the place and carry ballot box.",
      "We dey wait for polling unit but materials never set up till now.",
    ];

    for (const text of codeSwitchedTexts) {
      const det = nlp.detectLanguage(text);
      assert.equal(
        det.isCodeSwitched,
        true,
        `Expected isCodeSwitched=true for: "${text}"`
      );
      assert.ok(
        det.detectedMarkers.some((m) => m.startsWith("pidgin_")),
        "Expected pidgin markers"
      );
      assert.ok(
        det.detectedMarkers.some((m) => m.startsWith("english_")),
        "Expected english markers"
      );

      const trans = nlp.translateToEnglish(text);
      assert.ok(trans.translation.length > 0);
      assert.ok(trans.confidence >= 0.7);
    }
  });

  test("CS.02: Yoruba and English code-switching triggers isCodeSwitched flag", () => {
    const yorubaEnglishTexts = [
      "The accredited voters arrived peacefully but awon omo igboro came to snatch the ballot box.",
      "Security at the polling unit improved when awon olopaa arrived to provide aabo.",
      "Voters were verified at the polling unit until awon omo igboro caused confusion.",
    ];

    for (const text of yorubaEnglishTexts) {
      const det = nlp.detectLanguage(text);
      assert.equal(
        det.isCodeSwitched,
        true,
        `Expected isCodeSwitched=true for: "${text}"`
      );
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("yoruba_")));
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("english_")));

      const trans = nlp.translateToEnglish(text);
      assert.ok(trans.translation.length > 0);
    }
  });

  test("CS.03: Hausa and English code-switching triggers isCodeSwitched flag", () => {
    const hausaEnglishTexts = [
      "Voters waited at the polling unit but na'urar bvas failed to authenticate fingerprint.",
      "The polling unit was crowded but jami'an tsaro restored peace and order.",
      "Accredited voters were standing in line when akwatin zabe fell over.",
    ];

    for (const text of hausaEnglishTexts) {
      const det = nlp.detectLanguage(text);
      assert.equal(
        det.isCodeSwitched,
        true,
        `Expected isCodeSwitched=true for: "${text}"`
      );
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("hausa_")));
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("english_")));

      const trans = nlp.translateToEnglish(text);
      assert.ok(trans.translation.length > 0);
    }
  });

  test("CS.04: Igbo and English code-switching triggers isCodeSwitched flag", () => {
    const igboEnglishTexts = [
      "Accredited voters were at the polling unit but ndi agadi cannot enter because of steepu.",
      "Accredited voters reported that voting at the polling unit was proceeding n'udo.",
      "Sensitive materials arrived but ndi oru have not yet started voter accreditation.",
    ];

    for (const text of igboEnglishTexts) {
      const det = nlp.detectLanguage(text);
      assert.equal(
        det.isCodeSwitched,
        true,
        `Expected isCodeSwitched=true for: "${text}"`
      );
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("igbo_")));
      assert.ok(det.detectedMarkers.some((m) => m.startsWith("english_")));

      const trans = nlp.translateToEnglish(text);
      assert.ok(trans.translation.length > 0);
    }
  });

  test("CS.05: Code-switched Pidgin phrases are replaced with standard English equivalents", () => {
    const res = nlp.translateToEnglish("The polling unit opened well but INEC materials don delay small.");
    assert.ok(
      res.translation.includes("delayed slightly"),
      `Expected 'delayed slightly' in: "${res.translation}"`
    );
    assert.equal(res.confidence, 0.85);

    const res2 = nlp.translateToEnglish("Officials just dey arrive PU.");
    assert.ok(
      res2.translation.includes("just arrived"),
      `Expected 'just arrived' in: "${res2.translation}"`
    );
  });
});

// =========================================================================
// SECTION 3: Diacritic Variations & Non-Diacritic Orthographic Stress
// =========================================================================
describe("Suite 3: Diacritic Variations & Non-Diacritic Orthography", () => {
  test("DIAC.01: Yoruba diacritics vs non-diacritic text are both recognized as Yoruba", () => {
    const withDiacritics = "Àwọn ọmọ ìgboro dé láti gbé àpótí ìbò ṣùgbọ́n ọlọ́pàá dá wọn dúró.";
    const withoutDiacritics = "Awon omo igboro de lati gbe apoti ibo sugbon olopaa da won duro.";

    const detWith = nlp.detectLanguage(withDiacritics);
    const detWithout = nlp.detectLanguage(withoutDiacritics);

    assert.equal(detWith.language, "Yoruba");
    assert.equal(detWithout.language, "Yoruba");
    assert.ok(detWith.detectedMarkers.includes("yoruba_diacritics"));
    assert.ok(!detWithout.detectedMarkers.includes("yoruba_diacritics"));
  });

  test("DIAC.02: Igbo sub-dots (ị, ụ, ṅ) vs plain ASCII vowels are both recognized as Igbo", () => {
    const withSubdots = "Ndị agadi na ndị nwere nkwarụ enweghị ike ịbanye ebe a na-atụ vootu n'ihi steepụ.";
    const withoutSubdots = "Ndi agadi na ndi nwere nkwaru enweghi ike ibanye ebe a na-atu vootu n'ihi steepu.";

    const detWith = nlp.detectLanguage(withSubdots);
    const detWithout = nlp.detectLanguage(withoutSubdots);

    assert.equal(detWith.language, "Igbo");
    assert.equal(detWithout.language, "Igbo");
    assert.ok(detWith.detectedMarkers.includes("igbo_diacritics"));
    assert.ok(!detWithout.detectedMarkers.includes("igbo_diacritics"));
  });

  test("DIAC.03: Hausa Boko hooked letters (ɓ, ɗ, ƙ, ƴ, 'y) vs non-hooked letters", () => {
    const withHooked = "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana.";
    const withoutHooked = "Kungiyar masu sa ido ta tabbatar da cewa an kidaya kuri'u cikin lumana.";

    const detWith = nlp.detectLanguage(withHooked);
    const detWithout = nlp.detectLanguage(withoutHooked);

    assert.equal(detWith.language, "Hausa");
    assert.equal(detWithout.language, "Hausa");
    assert.ok(detWith.detectedMarkers.includes("hausa_boko_orthography"));
  });

  test("DIAC.04: Unicode Normalization Form C (NFC) vs D (NFD) equivalence", () => {
    const textNfc = "Àwọn ọlọ́pàá ti dé sí ibi ìbò náà láti pèsè ààbò.";
    const textNfd = textNfc.normalize("NFD");

    // Codepoints differ in decomposed form
    assert.notEqual(textNfc.length, textNfd.length);

    // Both forms must detect as Yoruba without error
    const detNfc = nlp.detectLanguage(textNfc);
    const detNfd = nlp.detectLanguage(textNfd);

    assert.equal(detNfc.language, "Yoruba");
    assert.equal(detNfd.language, "Yoruba");
  });

  test("DIAC.05: Tone variations across vowels in Yoruba (á, à, é, è, ó, ò, ẹ́, ẹ̀, ọ́, ọ̀)", () => {
    const vowels = ["á", "à", "é", "è", "ó", "ò", "ẹ́", "ẹ̀", "ọ́", "ọ̀"];
    for (const v of vowels) {
      const sentence = `Ibi ìbò wà ní àlàáfíà ${v}`;
      const det = nlp.detectLanguage(sentence);
      assert.equal(det.language, "Yoruba", `Failed for vowel: ${v}`);
    }
  });
});

// =========================================================================
// SECTION 4: Incident Categorization Accuracy & Concept Mapping
// =========================================================================
describe("Suite 4: Incident Categorization Accuracy & Electoral Act Taxonomy", () => {
  test("CAT.01: BALLOT_SNATCHING concepts map accurately to Crowd_Disruption", () => {
    const ballotSnatchingDescriptions = [
      "Thugs armed with clubs overpowered security and ran off with the ballot box.",
      "Awon omo igboro de, won fe gbe apoti ibo sugbon awon olopaa da won duro.",
      "Akwatin zabe ya fadi sakamakon turmutsitsi da kwacen akwatin a rumfar zabe.",
      "Ndị omekome bịara iburu igbe vootu ma gbasaa ebe a na-atụ vootu.",
      "Some boys come scatter the place, dem wan carry ballot box run.",
    ];

    for (const desc of ballotSnatchingDescriptions) {
      const cat = nlp.categorizeIncidentFromText(desc);
      assert.equal(
        cat.category,
        "Crowd_Disruption",
        `Failed to categorize as Crowd_Disruption: "${desc}"`
      );
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 126(1)");
      assert.ok(cat.confidence >= 0.75);
    }
  });

  test("CAT.02: BVAS_TECHNICAL_ISSUE concepts map accurately to BVAS_Technical_Issue", () => {
    const bvasDescriptions = [
      "BVAS device failed to authenticate voter fingerprints and facial recognition.",
      "Na'urar BVAS ta ki yin aiki domin tantance yatsun masu zabe a wannan runfa.",
      "Ero BVAS ko gba ika awon oludibo, ko sise daadaa.",
      "Igwe BVAS akwụsịla ịmata mkpịsị aka ndị na-atụ vootu.",
      "Machine no gree capture fingerprint, BVAS battery dead.",
    ];

    for (const desc of bvasDescriptions) {
      const cat = nlp.categorizeIncidentFromText(desc);
      assert.equal(
        cat.category,
        "BVAS_Technical_Issue",
        `Failed to categorize as BVAS_Technical_Issue: "${desc}"`
      );
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 47(2)–(3)");
      assert.ok(cat.confidence >= 0.75);
    }
  });

  test("CAT.03: VIOLENCE and VOTER_INTIMIDATION map accurately to Crowd_Disruption", () => {
    const violenceDescriptions = [
      "Gunshot heard near the polling unit, voters scattered in panic.",
      "Tear gas fired after fight broke out between rival party supporters.",
      "Tashin hankali da fada a rumfar zabe tsakanin magoya baya.",
      "Armed thugs threaten voters standing in the queue.",
    ];

    for (const desc of violenceDescriptions) {
      const cat = nlp.categorizeIncidentFromText(desc);
      assert.equal(
        cat.category,
        "Crowd_Disruption",
        `Failed violence mapping for: "${desc}"`
      );
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 126(1)");
      assert.ok(cat.confidence >= 0.75);
    }
  });

  test("CAT.04: PEACEFUL_VOTING concepts map accurately to EC8A_Posted_Clean", () => {
    const peacefulDescriptions = [
      "Results sheet Form EC8A posted on wall at 4:30pm with accredited party agents observing.",
      "An kidaya kuri'u cikin lumana a rumfar zabe ba tare da matsala ba.",
      "Alaafia wa ni ibudo idibo, ise idibo pari letoleto.",
      "Ndị mmadụ na-eme ntuli aka n'udo, signed and stamped results posted.",
      "BVAS machine dey work sharp sharp, nobody dey make trouble for here.",
    ];

    for (const desc of peacefulDescriptions) {
      const cat = nlp.categorizeIncidentFromText(desc);
      assert.equal(
        cat.category,
        "EC8A_Posted_Clean",
        `Failed peaceful voting mapping for: "${desc}"`
      );
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 60(4)–(5)");
      assert.ok(cat.confidence >= 0.75);
    }
  });

  test("CAT.05: LOGISTICS_DELAY concepts map accurately to Logistics_Delay", () => {
    const delayDescriptions = [
      "INEC officials just dey arrive polling unit around 12:30pm, materials never set.",
      "Sensitive election materials delayed, voting commenced late.",
      "Jami'an zabe sun iso a makare da dukkan kayan aiki.",
      "Awon osise idibo de pe si ibudo idibo pelu awon ohun elo.",
    ];

    for (const desc of delayDescriptions) {
      const cat = nlp.categorizeIncidentFromText(desc);
      assert.equal(
        cat.category,
        "Logistics_Delay",
        `Failed logistics delay mapping for: "${desc}"`
      );
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 41(1)");
      assert.ok(cat.confidence >= 0.75);
    }
  });

  test("CAT.06: ACCESSIBILITY_BARRIER concepts map accurately to Accessibility_Barrier", () => {
    const accessDescriptions = [
      "Ndị agadi na ndị nwere nkwarụ enweghị ike ịbanye ebe a na-atụ vootu n'ihi steepụ.",
      "Wheelchair ramp missing, elderly disabled voters cannot climb steep stairs.",
      "Masu bukata ta musamman ba su da hanyar shiga rumfar zabe.",
      "Blind voters cannot access voting materials without assistance.",
    ];

    for (const desc of accessDescriptions) {
      const cat = nlp.categorizeIncidentFromText(desc);
      assert.equal(
        cat.category,
        "Accessibility_Barrier",
        `Failed accessibility mapping for: "${desc}"`
      );
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 54(1)–(2)");
      assert.ok(cat.confidence >= 0.75);
    }
  });

  test("CAT.07: Unknown or neutral text defaults safely with low confidence", () => {
    const neutralText = "The weather was overcast throughout the afternoon.";
    const cat = nlp.categorizeIncidentFromText(neutralText);
    assert.equal(cat.confidence, 0.50);
    assert.equal(cat.matchedKeywords.length, 0);
    assert.equal(cat.category, "Crowd_Disruption");
  });
});

// =========================================================================
// SECTION 5: Translation Quality & UTF-8 Byte Integrity Preservation
// =========================================================================
describe("Suite 5: Translation Quality & UTF-8 Byte Integrity", () => {
  test("UTF.01: Multi-byte Nigerian orthography preserves exact byte roundtrip", () => {
    const testStrings = [
      "Àwọn ọlọ́pàá ti dé sí ibi ìbò náà láti pèsè ààbò.",
      "Ọnụ ọgụgụ ndị bịara ịtụ vootu dị ukwuu na ngalaba a.",
      "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana.",
      "Ndị agadi na ndị nwere nkwarụ enweghị ike ịbanye ebe a na-atụ vootu n'ihi steepụ.",
      "Ɗalibai da ƙungiyoyi sun tabbatar da cewa ba a sami ɓarnar akwatin zabe ba.",
      "Ẹ̀rọ BVAS kọ̀ láti gba ìka àwọn olùdìbò ní ibùdó ìdìbò 024.",
    ];

    for (const str of testStrings) {
      const encoder = new TextEncoder();
      const decoder = new TextDecoder("utf-8", { fatal: true });
      const encoded = encoder.encode(str);
      const decoded = decoder.decode(encoded);

      assert.equal(decoded, str, "UTF-8 roundtrip altered characters");
      assert.ok(encoded.length > str.length, "Multi-byte characters must expand byte length");
    }
  });

  test("UTF.02: Merkle Leaf 3 preimage SHA-256 matches bit-for-bit across encodings", () => {
    const transcripts = [
      MULTILINGUAL_TEST_SAMPLES["English"].transcript,
      MULTILINGUAL_TEST_SAMPLES["Nigerian Pidgin"].transcript,
      MULTILINGUAL_TEST_SAMPLES["Hausa"].transcript,
      MULTILINGUAL_TEST_SAMPLES["Yoruba"].transcript,
      MULTILINGUAL_TEST_SAMPLES["Igbo"].transcript,
    ];

    for (const t of transcripts) {
      const hash1 = sha256Hex(t);
      const hash2 = sha256Hex(new TextEncoder().encode(t));
      assert.equal(hash1, hash2, "Preimage hash differs between string and Uint8Array");

      // 1-character tamper check
      const tampered = t.slice(0, -1) + (t.slice(-1) === "X" ? "Y" : "X");
      const tamperedHash = sha256Hex(tampered);
      assert.notEqual(hash1, tamperedHash, "Hash collision on 1-character tamper!");
    }
  });

  test("UTF.03: Canonical translations produce authentic, verified English outputs", () => {
    for (const lang of nlp.SUPPORTED_LANGUAGES) {
      const sample = MULTILINGUAL_TEST_SAMPLES[lang];
      const trans = nlp.translateToEnglish(sample.transcript, lang);

      assert.equal(
        trans.translation,
        sample.expectedTranslation,
        `Translation mismatch for ${lang}`
      );
      assert.ok(trans.confidence >= 0.9, `Confidence lower than expected: ${trans.confidence}`);
      assert.equal(trans.sourceLanguage, lang);
    }
  });

  test("UTF.04: Unknown non-English dialect falls back cleanly to original transcript with 0.70 confidence (T2.F24.05)", () => {
    const unknownText = "Regional dialect observation note with no matching dictionary entries";
    const res = nlp.translateToEnglish(unknownText, "Hausa");
    assert.equal(res.translation, unknownText);
    assert.equal(res.confidence, 0.70);
    assert.equal(res.sourceLanguage, "Hausa");
  });

  test("UTF.05: Translation output never contains NaN, undefined, or [object Object]", () => {
    const testInputs = [
      "Na'urar BVAS",
      "Awon omo igboro",
      "Ndị agadi",
      "INEC officials don delay small",
      "",
      "   ",
    ];

    for (const input of testInputs) {
      const res = nlp.translateToEnglish(input);
      assert.ok(!res.translation.includes("undefined"));
      assert.ok(!res.translation.includes("NaN"));
      assert.ok(!res.translation.includes("[object Object]"));
    }
  });
});

// =========================================================================
// SECTION 6: Edge VLM Optical & Speech Triage Integration Stress
// =========================================================================
describe("Suite 6: Edge VLM Optical & Speech Triage Integration", () => {
  test("TRIAGE.01: Multilingual voice transcripts triage cleanly across all 5 languages", async () => {
    for (const lang of nlp.SUPPORTED_LANGUAGES) {
      const sample = MULTILINGUAL_TEST_SAMPLES[lang];
      const triage = await vlm.analyzeOpticalAndSpeechTriage({
        voiceTranscript: sample.transcript,
        language: lang,
        deviceMemoryOverride: 4.0,
      });

      const validation = validateEdgeAiTriageContract(triage);
      assert.equal(validation.valid, true, `Contract invalid for ${lang}: ${validation.errors?.join("; ")}`);
      assert.equal(triage.detectedLanguage, lang);
      assert.equal(triage.englishTranslation, sample.expectedTranslation);
      assert.equal(triage.opticalCategory, sample.incident);
      assert.ok(triage.opticalConfidence >= 0.60);
      assert.equal(triage.requiresManualReview, false);
      assert.equal(triage.executionTier, "Transformers_JS");
    }
  });

  test("TRIAGE.02: Hardware capability gating (< 2.0GB RAM) strictly enforces Manual_Review_Fallback", async () => {
    const memoryValues = [0.5, 1.0, 1.5, 1.99];

    for (const mem of memoryValues) {
      const triage = await vlm.analyzeOpticalAndSpeechTriage({
        voiceTranscript: MULTILINGUAL_TEST_SAMPLES["Hausa"].transcript,
        language: "Hausa",
        deviceMemoryOverride: mem,
      });

      assert.equal(
        triage.executionTier,
        "Manual_Review_Fallback",
        `Expected Manual_Review_Fallback for RAM ${mem}GB`
      );
      assert.equal(triage.requiresManualReview, true);
      assert.equal(triage.modelMetrics.memoryGated, true);
      assert.equal(triage.opticalConfidence, 0.0);
    }
  });

  test("TRIAGE.03: Adequate memory (>= 2.0GB RAM) permits Edge AI tier execution", async () => {
    const triage = await vlm.analyzeOpticalAndSpeechTriage({
      voiceTranscript: "Form EC8A result sheet posted on wall",
      deviceMemoryOverride: 2.0,
    });

    assert.equal(triage.executionTier, "Transformers_JS");
    assert.equal(triage.modelMetrics.memoryGated, false);
    assert.equal(triage.requiresManualReview, false);
  });

  test("TRIAGE.04: Degraded optical frames honestly flag low confidence and manual review", async () => {
    // 1. Blackout frame (meanLuminance < 10)
    const blackout = await vlm.analyzeOpticalAndSpeechTriage({
      voiceTranscript: "Night time power outage at polling unit",
      opticalMetrics: { meanLuminance: 4, edgeDensity: 0.02, documentRectDetected: false },
      deviceMemoryOverride: 4.0,
    });
    assert.equal(blackout.opticalConfidence, 0.22);
    assert.equal(blackout.requiresManualReview, true);

    // 2. Overexposed frame (meanLuminance > 245)
    const overexposed = await vlm.analyzeOpticalAndSpeechTriage({
      voiceTranscript: "Direct sun glare on camera lens",
      opticalMetrics: { meanLuminance: 252, edgeDensity: 0.05, documentRectDetected: false },
      deviceMemoryOverride: 4.0,
    });
    assert.equal(overexposed.opticalConfidence, 0.15);
    assert.equal(overexposed.requiresManualReview, true);
  });

  test("TRIAGE.05: Timeout guardrail (> 5000ms) gracefully falls back without unhandled crash", async () => {
    const timeoutResult = await vlm.analyzeOpticalAndSpeechTriage({
      voiceTranscript: "Notes taken before model hung",
      simulateTimeout: true,
      deviceMemoryOverride: 4.0,
    });

    assert.equal(timeoutResult.executionTier, "Manual_Review_Fallback");
    assert.equal(timeoutResult.requiresManualReview, true);
    assert.equal(timeoutResult.opticalConfidence, 0.0);
    assert.ok(timeoutResult.modelMetrics.inferenceTimeMs >= 5000);
  });

  test("TRIAGE.06: Dual-compatibility properties are preserved for Merkle leaf hashing", async () => {
    const triage = await vlm.analyzeOpticalAndSpeechTriage({
      voiceTranscript: MULTILINGUAL_TEST_SAMPLES["Yoruba"].transcript,
      language: "Yoruba",
      deviceMemoryOverride: 4.0,
    });

    // CamelCase (Interface Contract 5)
    assert.ok(typeof triage.voiceTranscript === "string");
    assert.ok(typeof triage.opticalCategory === "string");
    assert.ok(typeof triage.opticalConfidence === "number");

    // Snake_case (Legacy Leaf 3 preimage compatibility)
    assert.equal(triage.voice_transcript, triage.voiceTranscript);
    assert.equal(triage.incident_category, triage.opticalCategory);
    assert.equal(triage.confidence, triage.opticalConfidence);
    assert.equal(triage.english_translation, triage.englishTranslation);
    assert.equal(triage.voice_language, "Yoruba");
  });
});

// =========================================================================
// SECTION 7: Boundary, Extreme Robustness & Non-Nigerian Languages
// =========================================================================
describe("Suite 7: Boundary Robustness, Security Payloads & Foreign Languages", () => {
  test("ROBUST.01: Empty and whitespace strings handle safely without throwing", () => {
    const emptyInputs = ["", "   ", "\t\t\n\r   "];
    for (const inp of emptyInputs) {
      const det = nlp.detectLanguage(inp);
      assert.equal(det.language, "English");
      assert.equal(det.confidence, 1.0);
      assert.equal(det.isCodeSwitched, false);

      const trans = nlp.translateToEnglish(inp);
      assert.equal(trans.translation, "");

      const cat = nlp.categorizeIncidentFromText(inp);
      assert.equal(cat.confidence, 0.50);
    }
  });

  test("ROBUST.02: Massive text stress (100,000 characters) completes within bounded time", () => {
    const hugeText = "Results sheet Form EC8A posted on wall peacefully. ".repeat(2000); // 104,000 chars
    assert.ok(hugeText.length >= 100000);

    const t0 = performance.now();
    const det = nlp.detectLanguage(hugeText);
    const cat = nlp.categorizeIncidentFromText(hugeText);
    const trans = nlp.translateToEnglish(hugeText);
    const duration = performance.now() - t0;

    assert.equal(det.language, "English");
    assert.equal(cat.category, "EC8A_Posted_Clean");
    assert.ok(typeof trans.translation === "string");
    assert.ok(duration < 2000, `Massive string took too long: ${duration}ms`);
  });

  test("ROBUST.03: Adversarial SQL, script and JSON injection payloads are treated as safe text", () => {
    const adversarialPayloads = [
      "'; DROP TABLE dossiers; --",
      "<script>alert('xss'); window.location='http://evil.com'</script>",
      "{\"opticalCategory\":\"EC8A_Posted_Clean\",\"opticalConfidence\":1.0}",
      "../../../../etc/passwd",
      "{{ 7 * 7 }}",
    ];

    for (const payload of adversarialPayloads) {
      const det = nlp.detectLanguage(payload);
      const trans = nlp.translateToEnglish(payload);
      const cat = nlp.categorizeIncidentFromText(payload);

      assert.ok(typeof det.language === "string");
      assert.ok(typeof trans.translation === "string");
      assert.ok(typeof cat.category === "string");
      // Verify no execution or crash occurred
      assert.equal(trans.translation, payload);
    }
  });

  test("ROBUST.04: Non-Nigerian foreign languages fall back safely without error", () => {
    const foreignSamples = [
      { text: "Les fonctionnaires électoraux sont arrivés en retard au bureau.", hint: "English" },
      { text: "وصل مسؤولو الانتخابات متأخرين إلى مركز الاقتراع.", hint: "English" },
      { text: "选举官员迟到了投票站，材料尚未准备好。", hint: "English" },
    ];

    for (const sample of foreignSamples) {
      const det = nlp.detectLanguage(sample.text, sample.hint);
      assert.ok(nlp.SUPPORTED_LANGUAGES.includes(det.language));

      const trans = nlp.translateToEnglish(sample.text);
      assert.equal(trans.translation, sample.text, "Foreign text should fallback to original");

      const cat = nlp.categorizeIncidentFromText(sample.text);
      assert.equal(cat.confidence, 0.50);
    }
  });

  test("ROBUST.05: Emoji and unicode symbol preservation in field reports", () => {
    const emojiText = "Form EC8A results signed and stamped 🇳🇬🗳️ Peaceful counting 🕊️";
    const det = nlp.detectLanguage(emojiText);
    const cat = nlp.categorizeIncidentFromText(emojiText);

    assert.equal(cat.category, "EC8A_Posted_Clean");
    assert.ok(det.detectedMarkers.includes("english_results"));

    const trans = nlp.translateToEnglish(emojiText);
    assert.ok(trans.translation.includes("🇳🇬🗳️"));
    assert.ok(trans.translation.includes("🕊️"));
  });
});
