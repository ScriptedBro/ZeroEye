/**
 * ZeroEye Milestone 5.2 Adversarial Multilingual Stress Test Suite
 * Challenger: challenger_m5_2_1_rep (Empirical Challenger)
 *
 * Focus:
 * 1. Novel code-switched sentences (English + Pidgin, Hausa, Yoruba, Igbo).
 * 2. Novel dialectal variations not in any existing test fixtures.
 * 3. Verification of genuine rule-based translation behavior.
 * 4. Rigorous stress-testing of peaceful election phrases (EC8A_Posted_Clean)
 *    to guarantee ZERO false positive incident alerts, especially when equipment
 *    (BVAS, ballot box, materials) or security forces are mentioned.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import ts from "typescript";

const ROOT = process.cwd();
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ze-m5-rep-stress-"));

let nlp;
let vlm;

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

  nlp = await import(path.join(TMP_DIR, "multilingual-nlp.mjs"));
  vlm = await import(path.join(TMP_DIR, "edge-vlm-pii.mjs"));
});

after(() => {
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {}
});

// =========================================================================
// Suite 1: Novel Code-Switched Sentences Across All 4 Nigerian Languages
// =========================================================================
describe("Suite 1: Novel Code-Switched Sentences & Rule-Based Translation", () => {
  const codeSwitchedNovelCases = [
    {
      id: "CS-NOVEL-PID-1",
      lang: "Nigerian Pidgin",
      input: "At the primary school polling unit, inec officials just dey arrive around 11:15am and voting materials never set.",
      expectedCat: "Logistics_Delay",
      expectedFragment: "materials not yet set up",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-PID-2",
      lang: "Nigerian Pidgin",
      input: "Voters in line are angry because the biometric machine no gree capture fingerprint for polling booth.",
      expectedCat: "BVAS_Technical_Issue",
      expectedFragment: "failed to authenticate fingerprints",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-PID-3",
      lang: "Nigerian Pidgin",
      input: "Heavy tension as armed thugs come scatter the place and wan carry ballot box run.",
      expectedCat: "Crowd_Disruption",
      expectedFragment: "attempted to snatch the ballot box",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-PID-4",
      lang: "Nigerian Pidgin",
      input: "Physically challenged voters are stranded because elderly people no fit enter because of high step.",
      expectedCat: "Accessibility_Barrier",
      expectedFragment: "cannot enter due to high stairs",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-HAU-1",
      lang: "Hausa",
      input: "Accredited observer reports that na'urar bvas ta ki yin aiki domin tantance yatsun masu zabe at ward 4.",
      expectedCat: "BVAS_Technical_Issue",
      expectedFragment: "failed to authenticate",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-HAU-2",
      lang: "Hausa",
      input: "Serious commotion at polling booth as akwatin zabe ya fadi sakamakon turmutsitsi da kwacen akwatin.",
      expectedCat: "Crowd_Disruption",
      expectedFragment: "due to crowd surge and ballot snatching",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-HAU-3",
      lang: "Hausa",
      input: "Accredited voters at polling unit observed that jami'an zabe sun iso da dukkan kayan aiki but arrival delay occurred.",
      expectedCat: "Logistics_Delay",
      expectedFragment: "Electoral officials arrived with all materials",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-YOR-1",
      lang: "Yoruba",
      input: "Voter verification was halted when awon omo igboro de attempting to disrupt the polling unit.",
      expectedCat: "Crowd_Disruption",
      expectedFragment: "thugs",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-YOR-2",
      lang: "Yoruba",
      input: "Security at the polling unit was reinforced as awon olopaa ti de si ibi ibo naa lati pese aabo in a peaceful atmosphere.",
      expectedCat: "EC8A_Posted_Clean",
      expectedFragment: "security",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-YOR-3",
      lang: "Yoruba",
      input: "At ibudo idibo, arrival delay occurred because ko tii si ohun elo for accredited voters.",
      expectedCat: "Logistics_Delay",
      expectedFragment: "materials not yet available",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-IGB-1",
      lang: "Igbo",
      input: "Disabled voters protested because ndi nwere nkwaru enweghi ike ibanye ebe a na-atu vootu.",
      expectedCat: "Accessibility_Barrier",
      expectedFragment: "physically disabled voters",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-IGB-2",
      lang: "Igbo",
      input: "Voting was peaceful and credible as ndị ọrụ nhazi ntuli aka rutere n'oge at polling booth.",
      expectedCat: "EC8A_Posted_Clean",
      expectedFragment: "Electoral officials arrived on schedule",
      mustCodeSwitch: true,
    },
    {
      id: "CS-NOVEL-IGB-3",
      lang: "Igbo",
      input: "Accredited observers witnessed that igwe bvas akwụsịla ịmata mkpịsị aka of accredited voters.",
      expectedCat: "BVAS_Technical_Issue",
      expectedFragment: "failed to recognize fingerprints",
      mustCodeSwitch: true,
    },
  ];

  for (const tc of codeSwitchedNovelCases) {
    test(`REP.CS: ${tc.id} - ${tc.input.slice(0, 50)}...`, () => {
      const det = nlp.detectLanguage(tc.input);
      const trans = nlp.translateToEnglish(tc.input);
      const cat = nlp.categorizeIncidentFromText(tc.input);

      assert.equal(
        cat.category,
        tc.expectedCat,
        `[${tc.id}] Expected ${tc.expectedCat}, got ${cat.category} for: "${tc.input}"`
      );

      assert.ok(
        trans.translation.toLowerCase().includes(tc.expectedFragment.toLowerCase()),
        `[${tc.id}] Translation "${trans.translation}" missing expected fragment: "${tc.expectedFragment}"`
      );

      if (tc.mustCodeSwitch) {
        assert.equal(det.isCodeSwitched, true, `[${tc.id}] Expected isCodeSwitched=true`);
      }
    });
  }
});

// =========================================================================
// Suite 2: Novel Pure Dialectal Variations (Zero Overlap with Test Fixtures)
// =========================================================================
describe("Suite 2: Pure Dialectal Variations with Novel Timestamps and Vocabulary", () => {
  test("REP.NOVEL.01: Pidgin dynamic arrival timestamps regex extraction", () => {
    const times = ["07:30am", "09:45am", "12:00pm", "02:15pm", "04:50pm"];
    for (const t of times) {
      const text = `inec officials just dey arrive polling unit around ${t} and materials never set`;
      const trans = nlp.translateToEnglish(text, "Nigerian Pidgin");
      const cat = nlp.categorizeIncidentFromText(text, "Nigerian Pidgin");

      assert.equal(cat.category, "Logistics_Delay");
      assert.ok(
        trans.translation.includes(`at ${t}`),
        `Failed to preserve extracted dynamic timestamp ${t} in translation: "${trans.translation}"`
      );
      assert.ok(trans.translation.includes("materials not yet set up"));
    }
  });

  test("REP.NOVEL.02: Hausa hooked letters (Boko) detection and translation", () => {
    const text = "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana a Sabon Gari.";
    const det = nlp.detectLanguage(text);
    const trans = nlp.translateToEnglish(text);
    const cat = nlp.categorizeIncidentFromText(text);

    assert.equal(det.language, "Hausa");
    assert.ok(det.detectedMarkers.includes("hausa_boko_orthography"));
    assert.equal(cat.category, "EC8A_Posted_Clean");
    assert.ok(trans.translation.includes("votes were counted"));
    assert.ok(trans.translation.includes("peacefully"));
  });

  test("REP.NOVEL.03: Yoruba diacritic tone marks detection and categorization", () => {
    const text = "Àwọn ọlọ́pàá ti dé sí ibi ìbò náà láti pèsè ààbò fún àwọn olùdìbò ní àlàáfíà.";
    const det = nlp.detectLanguage(text);
    const cat = nlp.categorizeIncidentFromText(text);

    assert.equal(det.language, "Yoruba");
    assert.ok(det.detectedMarkers.includes("yoruba_diacritics"));
    assert.equal(cat.category, "EC8A_Posted_Clean");
  });

  test("REP.NOVEL.04: Igbo sub-dots and compound disability accessibility barrier", () => {
    const text = "Ndị agadi na ndị nwere nkwarụ enweghị ike ịbanye ebe a na-atụ vootu n'ihi steepụ.";
    const det = nlp.detectLanguage(text);
    const trans = nlp.translateToEnglish(text);
    const cat = nlp.categorizeIncidentFromText(text);

    assert.equal(det.language, "Igbo");
    assert.ok(det.detectedMarkers.includes("igbo_diacritics"));
    assert.equal(cat.category, "Accessibility_Barrier");
    assert.ok(trans.translation.includes("Elderly"));
    assert.ok(trans.translation.includes("physically disabled voters"));
    assert.ok(trans.translation.includes("cannot access"));
    assert.ok(trans.translation.includes("due to high stairs"));
  });
});

// =========================================================================
// Suite 3: Peaceful Election Phrases — Comprehensive False Positive Immunity
// =========================================================================
describe("Suite 3: Peaceful Election Phrases (EC8A_Posted_Clean) — False Positive Resistance", () => {
  const peacefulScenarios = [
    {
      title: "Clean EC8A Posting with party agents",
      text: "Results sheet Form EC8A posted on wall at 4:30pm with accredited party agents observing.",
    },
    {
      title: "Signed and stamped EC8A",
      text: "Form EC8A signed and stamped by all party agents and electoral officers.",
    },
    {
      title: "Results declared publicly",
      text: "Form EC8A results sheet posted on wall for all citizens to see in peace.",
    },
    {
      title: "Pidgin: BVAS machine working smoothly with zero trouble",
      text: "BVAS machine dey work sharp sharp, nobody dey make trouble for here.",
    },
    {
      title: "Pidgin: Calm polling unit",
      text: "Nobody dey make trouble for here, voting dey work sharp sharp.",
    },
    {
      title: "Pidgin: Clean voting process without wahala",
      text: "No trouble at all at this polling unit, everything dey work sharp sharp.",
    },
    {
      title: "Hausa: Peaceful vote count without problems",
      text: "An kidaya kuri'u cikin lumana a rumfar zabe ba tare da matsala ba.",
    },
    {
      title: "Hausa: Boko orthography peaceful verification",
      text: "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana.",
    },
    {
      title: "Hausa: Lami lafiya peaceful conclusion",
      text: "Lami lafiya an kammala zabe ba tare da matsala ba a rumfar zabe.",
    },
    {
      title: "Yoruba: Alaafia and orderly completion (letoleto)",
      text: "Alaafia wa ni ibudo idibo, ise idibo pari letoleto.",
    },
    {
      title: "Yoruba: Diacritics orderly completion",
      text: "Àlàáfíà wà ní ibùdó ìdìbò, gbogbo nkan lọ letoleto ko si wahala.",
    },
    {
      title: "Yoruba: Clean peaceful voting",
      text: "Ko si wahala ni ibudo idibo, ise idibo lo letoleto pelu àlàáfíà.",
    },
    {
      title: "Igbo: Voting proceeding peacefully in peace (n'udo)",
      text: "Ndị mmadụ na-eme ntuli aka n'udo, signed and stamped results posted.",
    },
    {
      title: "Igbo: Election completed in peace",
      text: "Ntuli aka gara n'udo n'enweghị nsogbu ọ bụla, signed and stamped Form EC8A.",
    },
    {
      title: "Equipment Mentioned in Clean Context: BVAS functioning properly",
      text: "The BVAS device operated smoothly and voting proceeded peacefully with Form EC8A posted on wall.",
    },
    {
      title: "Equipment Mentioned in Clean Context: Materials ready and peaceful",
      text: "Accredited party agents confirmed materials arrived on time and peaceful voting concluded with Form EC8A.",
    },
    {
      title: "Equipment Mentioned in Clean Context: Security protecting results",
      text: "Security forces ensured peaceful environment and Form EC8A results sheet posted on wall.",
    },
  ];

  for (const sc of peacefulScenarios) {
    test(`REP.PEACEFUL: ${sc.title}`, () => {
      const cat = nlp.categorizeIncidentFromText(sc.text);

      assert.equal(
        cat.category,
        "EC8A_Posted_Clean",
        `FALSE POSITIVE DETECTED! Expected EC8A_Posted_Clean, got ${cat.category} for: "${sc.text}"`
      );

      assert.equal(
        cat.electoralActSection,
        "Electoral Act 2022 § 60(4)–(5)",
        `Wrong Electoral Act section: expected § 60(4)-(5), got ${cat.electoralActSection}`
      );

      assert.ok(
        cat.confidence >= 0.70,
        `Confidence too low (${cat.confidence}) for clean peaceful phrase`
      );
    });
  }
});

// =========================================================================
// Suite 4: Adversarial & Edge Case Fuzzing
// =========================================================================
describe("Suite 4: Adversarial Fuzzing, Casing & Punctuation Invariance", () => {
  test("REP.FUZZ.01: ALL-CAPS handling for peaceful report", () => {
    const text = "BVAS MACHINE DEY WORK SHARP SHARP, NOBODY DEY MAKE TROUBLE FOR HERE.";
    const cat = nlp.categorizeIncidentFromText(text);
    assert.equal(cat.category, "EC8A_Posted_Clean");
    assert.ok(cat.confidence >= 0.75);
  });

  test("REP.FUZZ.02: Punctuation noise and excessive exclamation marks", () => {
    const text = "!!! INEC officials just dey arrive polling unit around 02:45pm... materials never set???";
    const trans = nlp.translateToEnglish(text);
    const cat = nlp.categorizeIncidentFromText(text);

    assert.equal(cat.category, "Logistics_Delay");
    assert.ok(trans.translation.includes("at 02:45pm"));
    assert.ok(trans.translation.includes("materials not yet set up"));
  });

  test("REP.FUZZ.03: Unicode Normalization Form D (NFD) decomposed input with phrase replacement", () => {
    const textNfc = "BVAS machine dey work sharp sharp, nobody dey make trouble for here.";
    const textNfd = textNfc.normalize("NFD");

    const transNfc = nlp.translateToEnglish(textNfc);
    const transNfd = nlp.translateToEnglish(textNfd);

    // Both must yield the same clean English translation
    assert.equal(transNfc.translation, transNfd.translation);
    assert.ok(transNfc.translation.includes("functioning very smoothly"));
  });

  test("REP.FUZZ.04: Edge AI triage invocation with novel peaceful Pidgin transcript", async () => {
    const result = await vlm.classifyObservationFromOpticalAndVoice({
      category: "EC8A_Posted_Clean",
      voiceTranscript: "Voting concluded peacefully, BVAS machine dey work sharp sharp, nobody dey make trouble for here.",
      language: "Nigerian Pidgin",
      deviceMemoryOverride: 4.0,
      opticalMetrics: {
        meanLuminance: 135,
        edgeDensity: 0.12,
        documentRectDetected: true,
      },
    });

    assert.equal(result.opticalCategory, "EC8A_Posted_Clean");
    assert.equal(result.requiresManualReview, false);
    assert.ok(result.opticalConfidence >= 0.60);
    assert.ok(result.englishTranslation.includes("functioning very smoothly"));
    assert.ok(result.englishTranslation.includes("no disturbance"));
  });
});
