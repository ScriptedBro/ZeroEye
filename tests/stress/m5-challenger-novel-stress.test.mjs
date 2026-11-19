/**
 * Milestone 5 Empirical Challenge Verification Suite — Challenger M5_2_1
 *
 * Exhaustive Empirical Verification of Multilingual NLP Engine (src/lib/ai/multilingual-nlp.ts):
 * 1. Verification of complete elimination of test oracle tables (CANONICAL_TRANSLATION_PAIRS).
 * 2. Novel Code-Switched sentences across English, Nigerian Pidgin, Hausa, Yoruba, and Igbo.
 * 3. Novel variations in domain dialect phrasings not present in any test fixtures.
 * 4. Comprehensive empirical verification that peaceful election phrases (EC8A_Posted_Clean)
 *    do NOT produce false positive incident alerts.
 * 5. Edge AI triage integration contract compliance with novel multilingual transcripts.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import ts from "typescript";

const ROOT = process.cwd();
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ze-m5-chal-"));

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
// Suite 1: Verification of Test Oracle Elimination
// =========================================================================
describe("Suite 1: Integrity Check — No Hardcoded Test Oracles", () => {
  test("CHAL.ORACLE.01: Source code contains zero instances of CANONICAL_TRANSLATION_PAIRS", () => {
    const nlpSource = fs.readFileSync(path.join(ROOT, "src/lib/ai/multilingual-nlp.ts"), "utf-8");
    assert.equal(
      nlpSource.includes("CANONICAL_TRANSLATION_PAIRS"),
      false,
      "CANONICAL_TRANSLATION_PAIRS must be completely eradicated"
    );
  });

  test("CHAL.ORACLE.02: Engine exports authentic domain phrase replacement dictionaries", () => {
    assert.ok(Array.isArray(nlp.PIDGIN_PHRASE_DICT), "PIDGIN_PHRASE_DICT must be exported");
    assert.ok(Array.isArray(nlp.HAUSA_PHRASE_DICT), "HAUSA_PHRASE_DICT must be exported");
    assert.ok(Array.isArray(nlp.YORUBA_PHRASE_DICT), "YORUBA_PHRASE_DICT must be exported");
    assert.ok(Array.isArray(nlp.IGBO_PHRASE_DICT), "IGBO_PHRASE_DICT must be exported");
    assert.ok(nlp.PIDGIN_PHRASE_DICT.length >= 20, "PIDGIN_PHRASE_DICT must have >= 20 entries");
    assert.ok(nlp.HAUSA_PHRASE_DICT.length >= 20, "HAUSA_PHRASE_DICT must have >= 20 entries");
    assert.ok(nlp.YORUBA_PHRASE_DICT.length >= 20, "YORUBA_PHRASE_DICT must have >= 20 entries");
    assert.ok(nlp.IGBO_PHRASE_DICT.length >= 20, "IGBO_PHRASE_DICT must have >= 20 entries");
  });
});

// =========================================================================
// Suite 2: Novel Code-Switched Sentences Verification
// =========================================================================
describe("Suite 2: Novel Code-Switched Sentences & Rule-Based Translation", () => {
  const codeSwitchedNovelCases = [
    {
      name: "English + Pidgin (Logistics Delay with novel time)",
      input: "Polling unit materials delayed because inec officials just dey arrive polling unit around 01:45pm and materials never set.",
      expectedCat: "Logistics_Delay",
      expectedTranslationFragments: ["materials not yet set up"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Pidgin (BVAS Fingerprint Failure)",
      input: "Registered voters are complaining because machine no gree capture fingerprint for polling booth.",
      expectedCat: "BVAS_Technical_Issue",
      expectedTranslationFragments: ["failed to authenticate fingerprints"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Pidgin (Snatch Ballot Box)",
      input: "Security police intervened when thugs scatter the place and wan carry ballot box run.",
      expectedCat: "Crowd_Disruption",
      expectedTranslationFragments: ["attempted to snatch the ballot box"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Hausa (BVAS Failure with novel phrasing)",
      input: "Accredited polling unit observers report that na'urar bvas ta ki aiki at this location.",
      expectedCat: "BVAS_Technical_Issue",
      expectedTranslationFragments: ["failed to work"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Hausa (Ballot Box Fell in Crowd Surge)",
      input: "Security at polling unit collapsed, ballot box fell and akwatin zabe ya fadi due to turmutsitsi.",
      expectedCat: "Crowd_Disruption",
      expectedTranslationFragments: ["Ballot box fell"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Hausa (Peaceful Vote Count)",
      input: "Voting concluded peacefully with accredited party agents and an kidaya kuri'u cikin lumana at the ward.",
      expectedCat: "EC8A_Posted_Clean",
      expectedTranslationFragments: ["peacefully"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Yoruba (Thugs & Ballot Box)",
      input: "Security at the polling unit was breached when awon omo igboro de trying to cause disruption.",
      expectedCat: "Crowd_Disruption",
      expectedTranslationFragments: ["thugs"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Yoruba (BVAS Fingerprint Issue with hint)",
      input: "Accreditation halted because ero bvas ko gba ika of registered voters.",
      hintLang: "Yoruba",
      expectedCat: "BVAS_Technical_Issue",
      expectedTranslationFragments: ["failed to authenticate fingerprints"],
      mustCodeSwitch: false,
    },
    {
      name: "English + Yoruba (Peaceful Voting)",
      input: "Observers confirmed that voting proceeded in alaafia without any incident.",
      expectedCat: "EC8A_Posted_Clean",
      expectedTranslationFragments: ["peace"],
      mustCodeSwitch: false,
    },
    {
      name: "English + Igbo (Thugs Snatch Ballot Box)",
      input: "Police security intervened when ndi omekome attempted iburu igbe vootu at ward 3.",
      expectedCat: "Crowd_Disruption",
      expectedTranslationFragments: ["to snatch the ballot box"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Igbo (BVAS Fingerprint Failure)",
      input: "Biometric machine failed as igwe bvas akwụsịla ịmata mkpịsị aka of voters at polling unit.",
      expectedCat: "BVAS_Technical_Issue",
      expectedTranslationFragments: ["failed to recognize fingerprints"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Igbo (Peaceful Voting)",
      input: "Turnout is peaceful and ndi mmadụ na-eme ntuli aka n'udo across all booths.",
      expectedCat: "EC8A_Posted_Clean",
      expectedTranslationFragments: ["peace"],
      mustCodeSwitch: true,
    },
    {
      name: "English + Igbo (Accessibility Stairs)",
      input: "Disabled voters at the polling unit were stranded because ndi nwere nkwarụ enweghị ike ịbanye due to steep stairs.",
      expectedCat: "Accessibility_Barrier",
      expectedTranslationFragments: ["physically disabled voters", "cannot access"],
      mustCodeSwitch: true,
    },
  ];

  for (const tc of codeSwitchedNovelCases) {
    test(`CHAL.CS: ${tc.name}`, () => {
      const det = nlp.detectLanguage(tc.input, tc.hintLang);
      const trans = nlp.translateToEnglish(tc.input, tc.hintLang);
      const cat = nlp.categorizeIncidentFromText(tc.input, tc.hintLang);

      // Verify categorization
      assert.equal(
        cat.category,
        tc.expectedCat,
        `Expected category ${tc.expectedCat} for: "${tc.input}" (got ${cat.category})`
      );
      assert.ok(cat.confidence >= 0.70, `Confidence must be >= 0.70 (got ${cat.confidence})`);

      // Verify translation substituted expected domain fragments
      for (const frag of tc.expectedTranslationFragments) {
        assert.ok(
          trans.translation.toLowerCase().includes(frag.toLowerCase()),
          `Translation "${trans.translation}" missing expected fragment: "${frag}"`
        );
      }

      // Verify code-switching flag if required
      if (tc.mustCodeSwitch) {
        assert.equal(det.isCodeSwitched, true, `Expected isCodeSwitched=true for: "${tc.input}"`);
      }
    });
  }
});

// =========================================================================
// Suite 3: Novel Unseen Variations in Regional Languages
// =========================================================================
describe("Suite 3: Novel Pure Regional Variations (Not in Fixtures)", () => {
  test("CHAL.NOVEL.01: Nigerian Pidgin — Logistics Delay with arbitrary clock time", () => {
    const times = ["08:45am", "10:15am", "01:30pm", "03:45pm"];
    for (const t of times) {
      const text = `INEC officials just dey arrive polling unit around ${t}, materials never set.`;
      const trans = nlp.translateToEnglish(text, "Nigerian Pidgin");
      const cat = nlp.categorizeIncidentFromText(text, "Nigerian Pidgin");

      assert.equal(cat.category, "Logistics_Delay");
      assert.ok(trans.translation.includes(`at ${t}`), `Translation should capture dynamic time ${t}`);
      assert.ok(trans.translation.includes("materials not yet set up"));
    }
  });

  test("CHAL.NOVEL.02: Hausa — Crowd Disruption variation with Boko orthography", () => {
    const text = "Akwatin zabe ya fadi sakamakon turmutsitsi da kwacen akwatin a runfar zabe.";
    const trans = nlp.translateToEnglish(text, "Hausa");
    const cat = nlp.categorizeIncidentFromText(text, "Hausa");

    assert.equal(cat.category, "Crowd_Disruption");
    assert.ok(trans.translation.includes("Ballot box fell"));
    assert.ok(trans.translation.includes("due to crowd surge and ballot snatching"));
    assert.ok(trans.translation.includes("polling unit"));
  });

  test("CHAL.NOVEL.03: Yoruba — Accessibility Barrier with diacritics", () => {
    const diacriticText = "Àwọn àgbàlagbà kò lè wọ inú yàrá ìdìbò nítorí àtẹ̀gùn gíga.";
    const catDiac = nlp.categorizeIncidentFromText(diacriticText, "Yoruba");
    assert.equal(catDiac.category, "Accessibility_Barrier");
  });

  test("CHAL.NOVEL.04: Igbo — BVAS recognition failure with sub-dot orthography", () => {
    const text = "Igwe BVAS akwụsịla ịmata mkpịsị aka ndị na-atụ vootu.";
    const trans = nlp.translateToEnglish(text, "Igbo");
    const cat = nlp.categorizeIncidentFromText(text, "Igbo");

    assert.equal(cat.category, "BVAS_Technical_Issue");
    assert.ok(trans.translation.includes("BVAS machine"));
    assert.ok(trans.translation.includes("failed to recognize fingerprints"));
  });
});

// =========================================================================
// Suite 4: Peaceful Election Phrases — Zero False Positive Incident Alerts
// =========================================================================
describe("Suite 4: Peaceful Election Phrases (EC8A_Posted_Clean) — Zero False Positives", () => {
  const peacefulElectionPhrases = [
    // 1. EC8A Form & Results Sheets
    {
      text: "Results sheet EC8A posted on wall at 4:30pm with accredited party agents observing.",
      source: "Canonical EC8A Post",
    },
    {
      text: "Form EC8A signed and stamped by accredited party agents.",
      source: "Signed & Stamped EC8A",
    },
    {
      text: "Official results sheet posted on wall for public inspection.",
      source: "Public Results Display",
    },
    {
      text: "EC8A results form publicly declared and signed.",
      source: "Results Form Declared",
    },

    // 2. English Peaceful Observations
    {
      text: "Voting proceeded peacefully throughout the day without disruption.",
      source: "English Peaceful Voting",
    },
    {
      text: "Accredited party agents observed peaceful counting of ballots.",
      source: "English Peaceful Counting",
    },
    {
      text: "Peaceful atmosphere at the polling unit, no trouble recorded.",
      source: "English No Trouble",
    },
    {
      text: "All party agents agreed on the count, peaceful election conclusion.",
      source: "English Election Conclusion",
    },

    // 3. Nigerian Pidgin Peaceful Observations
    {
      text: "BVAS machine dey work sharp sharp, nobody dey make trouble for here.",
      source: "Pidgin Working BVAS & No Trouble",
    },
    {
      text: "Nobody dey make trouble for here, everywhere just dey calm.",
      source: "Pidgin Nobody Make Trouble",
    },
    {
      text: "No trouble at all, voting dey work sharp sharp.",
      source: "Pidgin No Trouble & Sharp Sharp",
    },
    {
      text: "Accreditation dey work sharp sharp, peaceful for here.",
      source: "Pidgin Accreditation Sharp Sharp",
    },

    // 4. Hausa Peaceful Observations
    {
      text: "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana.",
      source: "Hausa Votes Counted Peacefully",
    },
    {
      text: "An kidaya kuri'u cikin lumana a rumfar zabe ba tare da matsala ba.",
      source: "Hausa Counted In Peace Without Problem",
    },
    {
      text: "Ba tare da matsala ba, an kammala zabe cikin lumana.",
      source: "Hausa Without Problem In Peace",
    },
    {
      text: "Lami lafiya an gama zabe a wannan runfa.",
      source: "Hausa Finished in Peace & Health",
    },

    // 5. Yoruba Peaceful Observations
    {
      text: "Àlàáfíà wà ní ibùdó ìdìbò, ko si wahala kankan.",
      source: "Yoruba Peace At Polling Unit No Trouble",
    },
    {
      text: "Alaafia wa ni ibudo idibo, ise idibo pari letoleto.",
      source: "Yoruba Election Finished Orderly In Peace",
    },
    {
      text: "Gbogbo nkan lo letoleto pelu àlàáfíà lai si wahala kankan.",
      source: "Yoruba Orderly With Peace Without Trouble",
    },
    {
      text: "Ko si wahala ni ibudo idibo, ise idibo lo letoleto.",
      source: "Yoruba No Trouble Voting Orderly",
    },

    // 6. Igbo Peaceful Observations
    {
      text: "Ndị mmadụ na-eme ntuli aka n'udo, signed and stamped results posted.",
      source: "Igbo Voting In Peace With Stamped Results",
    },
    {
      text: "Ntuli aka gara n'udo n'enweghị nsogbu ọ bụla taa.",
      source: "Igbo Election Proceeded In Peace",
    },
    {
      text: "Ndị mmadụ na-eme ntuli aka n'udo na nchekwa zuru oke.",
      source: "Igbo Voting In Peace With Full Security",
    },
    {
      text: "Ọrụ nhazi ntuli aka gara n'udo n'enweghị esemokwu.",
      source: "Igbo Election Operations In Peace",
    },

    // 7. Equipment Mentioned in Peaceful Context
    {
      text: "The BVAS device operated and voting proceeded peacefully with accredited party agents.",
      source: "BVAS Operated Peacefully",
    },
    {
      text: "INEC officials conducted peaceful voting and posted results sheet on wall.",
      source: "Officials Conducted Peaceful Voting",
    },
    {
      text: "Security personnel ensured peaceful voting, Form EC8A signed and stamped.",
      source: "Security Ensured Peaceful Voting",
    },
  ];

  for (const phrase of peacefulElectionPhrases) {
    test(`CHAL.PEACEFUL: ${phrase.source}`, () => {
      const cat = nlp.categorizeIncidentFromText(phrase.text);

      // Must be classified strictly as EC8A_Posted_Clean
      assert.equal(
        cat.category,
        "EC8A_Posted_Clean",
        `False positive alert! Expected EC8A_Posted_Clean, got ${cat.category} for: "${phrase.text}"`
      );

      // Electoral Act Section must map to Sec 60
      assert.equal(cat.electoralActSection, "Electoral Act 2022 § 60(4)–(5)");

      // Observational label must reflect clean results/peaceful post
      assert.ok(
        cat.observationalLabel.includes("Results Sheet Posted") ||
        cat.observationalLabel.includes("Form EC8A"),
        `Observational label should reflect clean posting: "${cat.observationalLabel}"`
      );

      // Confidence must be high (>= 0.75)
      assert.ok(
        cat.confidence >= 0.75,
        `Confidence too low for peaceful phrase (${cat.confidence})`
      );
    });
  }
});

// =========================================================================
// Suite 5: End-to-End Edge AI Integration with Novel Multilingual Input
// =========================================================================
describe("Suite 5: Edge AI Triage Integration with Novel Transcripts", () => {
  test("CHAL.TRIAGE.01: Peaceful Pidgin transcript triaged through Edge AI", async () => {
    const triage = await vlm.classifyObservationFromOpticalAndVoice({
      category: "EC8A_Posted_Clean",
      voiceTranscript: "BVAS machine dey work sharp sharp, nobody dey make trouble for here.",
      language: "Nigerian Pidgin",
      deviceMemoryOverride: 4.0,
      opticalMetrics: {
        meanLuminance: 140,
        edgeDensity: 0.10,
        documentRectDetected: true,
      },
    });

    assert.equal(triage.opticalCategory, "EC8A_Posted_Clean");
    assert.ok(triage.opticalConfidence >= 0.60, `Optical confidence must be >= 0.60 (got ${triage.opticalConfidence})`);
    assert.equal(triage.requiresManualReview, false);
    assert.ok(triage.englishTranslation.includes("functioning very smoothly"));
  });

  test("CHAL.TRIAGE.02: Novel Hausa incident transcript triaged through Edge AI", async () => {
    const triage = await vlm.classifyObservationFromOpticalAndVoice({
      category: "BVAS_Technical_Issue",
      voiceTranscript: "Na'urar BVAS ta ki yin aiki domin tantance yatsun masu zabe a wannan runfa.",
      language: "Hausa",
      deviceMemoryOverride: 4.0,
      opticalMetrics: {
        meanLuminance: 130,
        edgeDensity: 0.18,
        documentRectDetected: false,
      },
    });

    assert.equal(triage.opticalCategory, "BVAS_Technical_Issue");
    assert.ok(triage.opticalConfidence >= 0.60);
    assert.ok(triage.englishTranslation.includes("failed to authenticate"));
  });

  test("CHAL.TRIAGE.03: Novel Yoruba disruption transcript triaged through Edge AI", async () => {
    const triage = await vlm.classifyObservationFromOpticalAndVoice({
      category: "Crowd_Disruption",
      voiceTranscript: "Awon omo igboro de, won fe gbe apoti ibo sugbon awon olopaa da won duro.",
      language: "Yoruba",
      deviceMemoryOverride: 4.0,
      opticalMetrics: {
        meanLuminance: 125,
        edgeDensity: 0.32,
        documentRectDetected: false,
      },
    });

    assert.equal(triage.opticalCategory, "Crowd_Disruption");
    assert.ok(triage.opticalConfidence >= 0.60);
    assert.ok(triage.englishTranslation.includes("Thugs arrived attempting to snatch the ballot box"));
  });
});
