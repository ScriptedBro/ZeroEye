#!/usr/bin/env node

/**
 * ZeroEye End-to-End Test Suite Runner (Tiers 1–4)
 *
 * Usage:
 *   node scripts/run-e2e-tests.mjs [options]
 *
 * Options:
 *   --tier=<1|2|3|4|all>      Run tests for a specific tier (default: all)
 *   --milestone=<M1..M6>      Run tests mapped to a specific implementation milestone
 *   --feature=<1..29>         Run tests covering a specific feature index
 *   --json                    Output machine-readable JSON results
 *   --verbose                 Print detailed test outputs and logs
 *   --help                    Show help documentation
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

// Feature to milestone mapping
const FEATURE_MILESTONE_MAP = {
  1: "M1", 2: "M1", 3: "M1", 4: "M1", 5: "M1",
  6: "M1", 7: "M1", 8: "M1", 9: "M1", 10: "M1",
  11: "M2", 12: "M2", 13: "M2", 14: "M2",
  15: "M3", 16: "M3", 17: "M3", 18: "M3",
  19: "M4", 20: "M4", 21: "M4", 22: "M4",
  23: "M5", 24: "M5", 25: "M5",
  26: "M6", 27: "M6", 28: "M6", 29: "M6",
};

// Test inventory
const TEST_FILES = {
  tier1: [
    { file: "tests/e2e/tier1-features/t1-f01-f10-mobile-ux.test.mjs", features: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], milestones: ["M1"] },
    { file: "tests/e2e/tier1-features/t1-f11-f14-auth-gating.test.mjs", features: [11, 12, 13, 14], milestones: ["M2"] },
    { file: "tests/e2e/tier1-features/t1-f15-f22-persistence-crypto.test.mjs", features: [15, 16, 17, 18, 19, 20, 21, 22], milestones: ["M3", "M4"] },
    { file: "tests/e2e/tier1-features/t1-f23-f25-edge-ai.test.mjs", features: [23, 24, 25], milestones: ["M5"] },
    { file: "tests/e2e/tier1-features/t1-f26-f29-quality-ac.test.mjs", features: [26, 27, 28, 29], milestones: ["M6"] },
  ],
  tier2: [
    { file: "tests/e2e/tier2-boundary/t2-f01-f10-boundaries.test.mjs", features: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], milestones: ["M1"] },
    { file: "tests/e2e/tier2-boundary/t2-f11-f14-boundaries.test.mjs", features: [11, 12, 13, 14], milestones: ["M2"] },
    { file: "tests/e2e/tier2-boundary/t2-f15-f22-boundaries.test.mjs", features: [15, 16, 17, 18, 19, 20, 21, 22], milestones: ["M3", "M4"] },
    { file: "tests/e2e/tier2-boundary/t2-f23-f25-boundaries.test.mjs", features: [23, 24, 25], milestones: ["M5"] },
    { file: "tests/e2e/tier2-boundary/t2-f26-f29-boundaries.test.mjs", features: [26, 27, 28, 29], milestones: ["M6"] },
  ],
  tier3: [
    { file: "tests/e2e/tier3-interactions/t3-cross-feature.test.mjs", features: Array.from({ length: 29 }, (_, i) => i + 1), milestones: ["M1", "M2", "M3", "M4", "M5", "M6"] },
  ],
  tier4: [
    { file: "tests/e2e/tier4-scenarios/t4-election-day-scenarios.test.mjs", features: Array.from({ length: 29 }, (_, i) => i + 1), milestones: ["M1", "M2", "M3", "M4", "M5", "M6"] },
  ],
};

function parseCommandLineArgs() {
  const args = process.argv.slice(2);
  const options = {
    tier: "all",
    milestone: null,
    feature: null,
    json: false,
    verbose: false,
    help: false,
  };

  for (const arg of args) {
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--verbose" || arg === "-v") {
      options.verbose = true;
    } else if (arg.startsWith("--tier=")) {
      options.tier = arg.split("=")[1];
    } else if (arg.startsWith("--milestone=")) {
      options.milestone = arg.split("=")[1].toUpperCase();
    } else if (arg.startsWith("--feature=")) {
      options.feature = parseInt(arg.split("=")[1], 10);
    }
  }

  return options;
}

function printHelp() {
  console.log(`
ZeroEye E2E Test Suite Runner

Usage:
  node scripts/run-e2e-tests.mjs [options]

Options:
  --tier=<1|2|3|4|all>      Select test tier to execute (default: all)
  --milestone=<M1..M6>      Filter tests covering a specific milestone
  --feature=<1..29>         Filter tests covering a specific feature
  --json                    Output JSON test execution summary
  --verbose                 Stream individual test assertions
  --help                    Show this documentation
`);
}

function resolveFilesToRun(options) {
  let candidateTiers = ["tier1", "tier2", "tier3", "tier4"];
  if (options.tier && options.tier !== "all") {
    const selected = `tier${options.tier}`;
    if (TEST_FILES[selected]) {
      candidateTiers = [selected];
    } else {
      console.error(`Unknown tier: ${options.tier}`);
      process.exit(1);
    }
  }

  const selectedFiles = new Set();
  for (const tierKey of candidateTiers) {
    const list = TEST_FILES[tierKey] || [];
    for (const item of list) {
      if (options.milestone && !item.milestones.includes(options.milestone)) {
        continue;
      }
      if (options.feature && !item.features.includes(options.feature)) {
        continue;
      }
      selectedFiles.add(item.file);
    }
  }

  return Array.from(selectedFiles);
}

async function runTestFile(filePath, verbose) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(process.execPath, ["--test", "--test-force-exit", filePath], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      if (verbose) process.stdout.write(chunk);
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (verbose) process.stderr.write(chunk);
    });

    child.on("close", (code) => {
      const durationMs = Math.round(performance.now() - t0);
      // Extract test counts from output
      const passMatch = stdout.match(/ℹ pass (\d+)/);
      const failMatch = stdout.match(/ℹ fail (\d+)/);
      const testsMatch = stdout.match(/ℹ tests (\d+)/);

      const passCount = passMatch ? parseInt(passMatch[1], 10) : 0;
      const failCount = failMatch ? parseInt(failMatch[1], 10) : (code !== 0 ? 1 : 0);
      const totalTests = testsMatch ? parseInt(testsMatch[1], 10) : (passCount + failCount);

      resolve({
        file: filePath,
        code,
        durationMs,
        passCount,
        failCount,
        totalTests,
        stdout,
        stderr,
      });
    });
  });
}

async function main() {
  const options = parseCommandLineArgs();

  if (options.help) {
    printHelp();
    process.exit(0);
  }

  const files = resolveFilesToRun(options);

  if (files.length === 0) {
    console.error("No test files matched the specified filter criteria.");
    process.exit(1);
  }

  if (!options.json) {
    console.log("==================================================================");
    console.log("       ZeroEye Cryptographic & E2E Test Suite Runner (Tiers 1–4)   ");
    console.log("==================================================================");
    console.log(`Target filter: Tier=${options.tier} | Milestone=${options.milestone || "ANY"} | Feature=${options.feature || "ANY"}`);
    console.log(`Discovered ${files.length} test suite file(s) to execute:\n`);
    for (const f of files) {
      console.log(`  • ${f}`);
    }
    console.log("\nStarting execution...\n");
  }

  const results = [];
  let totalPass = 0;
  let totalFail = 0;
  let totalTests = 0;
  const overallStart = performance.now();

  for (const file of files) {
    if (!options.json && !options.verbose) {
      process.stdout.write(`Running ${file} ... `);
    }
    const res = await runTestFile(file, options.verbose);
    results.push(res);
    totalPass += res.passCount;
    totalFail += res.failCount;
    totalTests += res.totalTests;

    if (!options.json && !options.verbose) {
      if (res.code === 0) {
        console.log(`✅ PASS (${res.passCount} tests, ${res.durationMs}ms)`);
      } else {
        console.log(`❌ FAIL (${res.failCount} failed, ${res.durationMs}ms)`);
        if (res.stderr) console.error(res.stderr);
      }
    }
  }

  const overallDurationMs = Math.round(performance.now() - overallStart);

  if (options.json) {
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      overallDurationMs,
      totalFiles: files.length,
      totalTests,
      totalPass,
      totalFail,
      allPassed: totalFail === 0,
      suites: results.map((r) => ({
        file: r.file,
        passed: r.code === 0,
        passCount: r.passCount,
        failCount: r.failCount,
        durationMs: r.durationMs,
      })),
    }, null, 2));
  } else {
    console.log("\n==================================================================");
    console.log("                       TEST EXECUTION SUMMARY                     ");
    console.log("==================================================================");
    console.log(`Total Suites : ${files.length}`);
    console.log(`Total Tests  : ${totalTests}`);
    console.log(`Passed Tests : ${totalPass}`);
    console.log(`Failed Tests : ${totalFail}`);
    console.log(`Total Time   : ${overallDurationMs}ms`);
    console.log("==================================================================");

    if (totalFail === 0) {
      console.log("🎉 ALL E2E TEST SUITES PASSED CLEANLY WITH ZERO ERRORS!");
    } else {
      console.log(`⚠️  ${totalFail} TEST(S) FAILED. See details above.`);
    }
  }

  process.exit(totalFail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("Fatal runner error:", err);
  process.exit(1);
});
