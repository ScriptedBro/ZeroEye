"use client";

import React, { useState } from "react";
import Link from "next/link";
import { LimitationsModal } from "./LimitationsModal";
import {
  ArrowRight,
  Camera,
  FileCheck2,
  Info,
  Menu,
  Plus,
  Radio,
  Shield,
  Users,
  X,
} from "lucide-react";

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Snap & blur on-device",
    body: "Capture a still photo, let the offline face detector blur bystanders automatically, and dictate notes in English, Pidgin, Hausa, Yoruba, or Igbo.",
  },
  {
    num: "02",
    title: "Seal without GPS export",
    body: "Your phone proves you stood inside the polling-unit perimeter without ever leaving exact coordinates in the file, then locks the record with an 8-leaf SHA-256 seal.",
  },
  {
    num: "03",
    title: "Anchor via 160-char SMS",
    body: "When mobile broadband fails—common across 41.8% of polling units—send one compact SMS fingerprint so full media can sync later without losing timing proof.",
  },
  {
    num: "04",
    title: "2-of-2 supervisor sign-off",
    body: "Two accredited Situation Room supervisors review the severity-ranked queue and counter-sign before anything is published, pushing a receipt status back to your phone.",
  },
] as const;

const SAFEGUARD_ITEMS = [
  {
    title: "Anonymous by default — zero voter card or phone number collected",
    detail:
      "Observers enroll with a device-generated cryptographic keypair. No NIN, PVC VIN, or phone number is ever requested or hashed.",
  },
  {
    title: "On-device face redaction & voice triage across 5 Nigerian languages",
    detail:
      "UltraFace ONNX auto-blurs bystander faces locally, while our 86 KB Track 5 triage model scores severity offline in English, Pidgin, Hausa, Yoruba, and Igbo.",
  },
  {
    title: "Honest confidence gating & explicit Demo Mode labeling",
    detail:
      "Low-confidence reports are automatically routed to mandatory human review, and simulated Demo GPS tests are stamped DEMO GPS—never cryptographically verified.",
  },
  {
    title: "Strictly decision-support under the Electoral Act 2022",
    detail:
      "Classifies observable procedural events (Form EC8A posting, BVAS delays, logistics, accessibility) with zero live electoral server touchpoints and zero outcome declarations.",
  },
] as const;

const FAQ_ITEMS = [
  {
    q: "Does ZeroEye track or store an observer's GPS coordinates?",
    a: "No. Your phone reads GPS locally to prove presence inside the selected polling-unit boundary via a browser Groth16 proof, then discards raw latitude and longitude before sealing or syncing.",
  },
  {
    q: "What happens if there is no mobile internet at the polling unit?",
    a: "Reports save immediately to an AES-GCM encrypted local outbox on the handset. One tap composes a 160-character GSM SMS anchor that locks the timestamp and cryptographic fingerprint until broadband returns.",
  },
  {
    q: "Can a single supervisor publish or alter an observation?",
    a: "No. Every dossier requires two distinct accredited CSO supervisors to sign with independent credentials, and changing even a single byte invalidates the 8-leaf SHA-256 Merkle root in the public verifier.",
  },
  {
    q: "How does an observer know whether their report was received or acted on?",
    a: "Each saved receipt polls the Situation Room status endpoint using only its anonymous dossier ID, displaying live handling stages: Received, Under Review, Verified & Published, or Escalated.",
  },
] as const;

export function LandingPage() {
  const [isLimitationsOpen, setIsLimitationsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip text-[#16241d]">
      {/* Archival Masthead — Single Row on Mobile with Accessible Drawer */}
      <header className="sticky top-0 z-30 border-b-2 border-[#16241d] bg-[#fbf9f3]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6 sm:py-3">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#16241d] bg-[#16241d] text-[#f1cf4a] shadow-[3px_3px_0_#116a43] sm:h-11 sm:w-11">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 leading-tight">
              <span
                translate="no"
                className="font-editorial block text-lg font-bold tracking-tight text-[#16241d] sm:text-xl"
              >
                ZeroEye
              </span>
              <span className="tabular-mono hidden truncate text-[11px] font-medium text-[#4a5b52] sm:block">
                POLLING-UNIT WITNESS LEDGER
              </span>
            </div>
          </Link>

          <nav
            aria-label="Landing page sections"
            className="hidden items-center gap-6 text-sm font-semibold text-[#16241d] md:flex"
          >
            <a
              href="#how-it-works"
              className="py-2 underline-offset-4 hover:text-[#116a43] hover:underline"
            >
              How it works
            </a>
            <a
              href="#safeguards"
              className="py-2 underline-offset-4 hover:text-[#116a43] hover:underline"
            >
              Safeguards
            </a>
            <a
              href="#portals"
              className="py-2 underline-offset-4 hover:text-[#116a43] hover:underline"
            >
              Workspaces
            </a>
            <a
              href="#faq"
              className="py-2 underline-offset-4 hover:text-[#116a43] hover:underline"
            >
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsLimitationsOpen(true)}
              aria-label="System Boundaries"
              className="btn-tactile-paper hidden min-h-11 items-center gap-1.5 px-3 py-2 text-xs sm:flex sm:text-sm"
            >
              <Info className="h-4 w-4 text-[#116a43]" aria-hidden="true" />
              <span>Boundaries</span>
            </button>
            <Link
              href="/workbench?view=capture&onboard=1"
              className="btn-tactile-primary flex min-h-11 items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap sm:px-4 sm:text-sm"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Observe</span>
              <span className="hidden sm:inline">Now</span>
            </Link>
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
              className="btn-tactile-paper flex min-h-11 min-w-11 items-center justify-center md:hidden"
            >
              {isMobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {isMobileMenuOpen && (
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="border-t-2 border-[#16241d] bg-[#f3eee2] px-4 py-3 md:hidden"
          >
            <div className="flex flex-col divide-y divide-[#16241d]/15 text-sm font-bold text-[#16241d]">
              <a
                href="#how-it-works"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 items-center py-2 hover:text-[#116a43]"
              >
                How it works
              </a>
              <a
                href="#safeguards"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 items-center py-2 hover:text-[#116a43]"
              >
                Field safeguards
              </a>
              <a
                href="#portals"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 items-center py-2 hover:text-[#116a43]"
              >
                Workspaces
              </a>
              <a
                href="#faq"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 items-center py-2 hover:text-[#116a43]"
              >
                FAQ
              </a>
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsLimitationsOpen(true);
                }}
                className="flex min-h-11 items-center gap-2 py-2 text-left text-[#116a43]"
              >
                <Info className="h-4 w-4" aria-hidden="true" />
                <span>System Boundaries</span>
              </button>
            </div>
          </nav>
        )}
      </header>

      <main id="main-workspace" className="flex-1">
        {/* Hero: Asymmetric Editorial Copy + Tilted Perforated Witness Dispatch Slip */}
        <section className="overflow-x-clip border-b-2 border-[#16241d]">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:py-16">
            {/* Left Column: Plain-English Thesis & Actions */}
            <div className="min-w-0 space-y-5 sm:space-y-6">
              <h1 className="font-editorial max-w-[15ch] text-[2.15rem] leading-[1.06] font-bold text-[#16241d] sm:text-5xl lg:text-[3.5rem]">
                Tamper-evident election reports that work without internet.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-[#4a5b52] sm:text-lg">
                Built for field observers across Nigeria&apos;s 36 states and
                FCT, where 41.8% of polling units face weak or zero mobile
                broadband. Blur bystander faces offline, prove polling-unit
                presence without exporting GPS, and anchor receipts over
                160-character SMS.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
                <Link
                  href="/workbench?view=capture&onboard=1"
                  className="btn-tactile-primary flex min-h-12 w-full items-center justify-center gap-2 px-5 py-3 text-sm sm:w-auto sm:text-base"
                >
                  <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Start Field Observation</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>

                <Link
                  href="/verifier"
                  className="btn-tactile-paper flex min-h-12 w-full items-center justify-center gap-2 px-5 py-3 text-sm sm:w-auto sm:text-base"
                >
                  <FileCheck2
                    className="h-4 w-4 shrink-0 text-[#116a43]"
                    aria-hidden="true"
                  />
                  <span>Verify a Dossier</span>
                </Link>
              </div>

              {/* Compact Tabular Field Spec Ledger */}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-t-2 border-dashed border-[#16241d]/30 pt-5 sm:grid-cols-3 sm:gap-x-6">
                <div className="min-w-0">
                  <dt className="tabular-mono text-[11px] font-medium text-[#4a5b52] sm:text-xs">
                    Identity collected
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-[#16241d] sm:text-sm">
                    None (anonymous key)
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="tabular-mono text-[11px] font-medium text-[#4a5b52] sm:text-xs">
                    Publication gate
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-[#16241d] sm:text-sm">
                    2-of-2 CSO signatures
                  </dd>
                </div>
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <dt className="tabular-mono text-[11px] font-medium text-[#4a5b52] sm:text-xs">
                    Field languages
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-[#16241d] sm:text-sm">
                    EN, Pidgin, HA, YO, IG
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right Column: Centerpiece Perforated Witness Dispatch Slip */}
            <div className="relative min-w-0 pt-3 pb-7 lg:pl-4">
              <article
                aria-label="Specimen polling unit witness dispatch slip"
                className="artifact-slip relative p-4 sm:p-6 lg:rotate-[1.4deg]"
              >
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  <span className="specimen-watermark" aria-hidden="true">
                    SPECIMEN
                  </span>
                </div>

                {/* Slip Masthead */}
                <div className="relative z-10 flex flex-wrap items-start justify-between gap-2 border-b-2 border-[#16241d] pb-3">
                  <div className="min-w-0">
                    <p className="tabular-mono text-[10px] font-semibold tracking-wider text-[#4a5b52] uppercase sm:text-[11px]">
                      Form ZE-01 · Witness Dispatch
                    </p>
                    <p className="font-editorial text-base font-bold text-[#16241d] sm:text-lg">
                      Civic Observation Receipt
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <span className="tabular-mono block text-[10px] text-[#4a5b52] sm:text-[11px]">
                      DISPATCH NO.
                    </span>
                    <span className="tabular-mono hero-serial-type text-xs font-bold text-[#16241d] sm:text-sm">
                      ZE-24-08-0041
                    </span>
                  </div>
                </div>

                {/* Structured Archival Ledger Fields */}
                <dl className="relative z-10 mt-3 divide-y divide-dashed divide-[#16241d]/25 text-xs sm:mt-4 sm:text-sm">
                  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                    <dt className="tabular-mono text-[11px] text-[#4a5b52] sm:text-xs">
                      POLLING UNIT
                    </dt>
                    <dd className="font-semibold text-[#16241d]">
                      PU 24-08-09-004 · Eti-Osa, Lagos
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                    <dt className="tabular-mono text-[11px] text-[#4a5b52] sm:text-xs">
                      OBSERVATION
                    </dt>
                    <dd className="font-semibold text-[#16241d]">
                      BVAS accreditation delay (38 min)
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                    <dt className="tabular-mono text-[11px] text-[#4a5b52] sm:text-xs">
                      PRIVACY MASK
                    </dt>
                    <dd className="tabular-mono font-semibold text-[#116a43]">
                      3 faces auto-blurred on-device
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                    <dt className="tabular-mono text-[11px] text-[#4a5b52] sm:text-xs">
                      GPS EXPORTED
                    </dt>
                    <dd className="tabular-mono font-semibold text-[#16241d]">
                      NONE · Groth16 150m perimeter OK
                    </dd>
                  </div>

                  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                    <dt className="tabular-mono text-[11px] text-[#4a5b52] sm:text-xs">
                      8-LEAF MERKLE
                    </dt>
                    <dd className="tabular-mono text-xs font-semibold text-[#16241d]">
                      0x9f4a…c218 · ECDSA P-256
                    </dd>
                  </div>
                </dl>

                {/* Handwritten Dual-Supervisor Signatures + Weathered Stamp */}
                <div className="relative z-10 mt-4 flex flex-wrap items-end justify-between gap-3 border-t-2 border-[#16241d] pt-3.5">
                  <div className="min-w-0">
                    <span className="tabular-mono block text-[10px] text-[#4a5b52] sm:text-[11px]">
                      CO-SIGNED (2 OF 2 CSO)
                    </span>
                    <p className="font-hand hero-sig-draw text-2xl leading-none font-bold text-[#16241d]">
                      A. Bello / C. Okafor
                    </p>
                  </div>

                  <div
                    className="rubber-stamp rubber-stamp-verified hero-stamp-thump shrink-0 text-[11px] sm:text-sm"
                    aria-label="Verified 2 of 2 stamp"
                  >
                    VERIFIED · 2/2
                  </div>
                </div>

                {/* SMS Anchor Strip */}
                <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 bg-[#16241d] px-3 py-2 text-[#fbf9f3]">
                  <span className="tabular-mono flex min-w-0 items-center gap-1.5 text-[10px] break-all sm:text-[11px]">
                    <Radio
                      className="h-3.5 w-3.5 shrink-0 text-[#f1cf4a]"
                      aria-hidden="true"
                    />
                    <span>ZE:v1:240809004:9F4AC218:BVAS</span>
                  </span>
                  <span className="tabular-mono shrink-0 text-[10px] font-semibold whitespace-nowrap text-[#f1cf4a] sm:text-[11px]">
                    160-CHAR SMS
                  </span>
                </div>

                {/* Sliding Canary Priority Tag — stays flush inside mobile viewport */}
                <div className="hero-tag-slide absolute right-2 -bottom-4 z-20 border-2 border-[#16241d] bg-[#f1cf4a] px-2.5 py-1 shadow-[3px_3px_0_#16241d] sm:-right-3 sm:-bottom-5 sm:px-3 sm:py-1.5">
                  <span className="tabular-mono text-[11px] font-bold text-[#16241d] sm:text-xs">
                    SEV 3.1/4 · RECEIPT LOCKED
                  </span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section 2: Cyclic 4-Step Dashed Workflow Loop (Track 5E Return Loop) */}
        <section
          id="how-it-works"
          className="border-b-2 border-[#16241d] bg-[#fbf9f3] py-10 sm:py-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-editorial text-2xl font-bold text-[#16241d] sm:text-4xl">
                From polling unit to verified receipt in four steps
              </h2>
              <p className="mt-2 text-sm text-[#4a5b52] sm:text-base">
                Designed for bright daylight, low-end Android handsets, and
                closing the feedback loop so observers always see how their
                report was handled.
              </p>
            </div>

            <ol className="workflow-loop mt-8 sm:mt-10">
              {WORKFLOW_STEPS.map((step) => (
                <li key={step.num} className="flex min-w-0 flex-col">
                  <div className="relative z-10 inline-flex h-10 w-10 items-center justify-center border-2 border-[#16241d] bg-[#f1cf4a] text-sm font-bold text-[#16241d] shadow-[3px_3px_0_#16241d]">
                    <span className="tabular-mono">{step.num}</span>
                  </div>
                  <h3 className="font-editorial mt-3.5 text-lg font-bold text-[#16241d] sm:mt-4 sm:text-xl">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#4a5b52]">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>

            {/* Dashed Return Bracket Encoding Track 5E Feedback Loop */}
            <div className="workflow-loop-return" aria-hidden="true" />
            <p className="tabular-mono mt-4 border-l-2 border-dashed border-[#116a43] pl-3 text-xs font-semibold text-[#116a43] lg:mt-3 lg:border-l-0 lg:pl-6">
              ↑ Track 5E Receipt Loop: Handling status (Received → Under Review
              → Verified / Escalated) returns to the observer&apos;s Saved
              Reports outbox.
            </p>
          </div>
        </section>

        {/* Section 3: Ruled-Paper Field Safeguards Checklist Sheet */}
        <section
          id="safeguards"
          className="border-b-2 border-[#16241d] py-10 sm:py-14"
        >
          <div className="mx-auto grid max-w-6xl items-start gap-8 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="min-w-0 space-y-4">
              <h2 className="font-editorial text-2xl font-bold text-[#16241d] sm:text-4xl">
                Civic accountability, never automated adjudication
              </h2>
              <p className="text-sm leading-relaxed text-[#4a5b52] sm:text-base">
                Every safeguard is built directly into the handset and ledger
                protocol—protecting volunteer safety while keeping independent
                human verification in charge.
              </p>

              {/* Model Evidence Proof Strip */}
              <div className="artifact-sheet-flat bg-[#f3eee2] p-4">
                <p className="tabular-mono text-xs font-bold text-[#16241d]">
                  VERIFIED ON-DEVICE ML BENCHMARK
                </p>
                <dl className="mt-2.5 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-[#4a5b52]">Out-of-domain accuracy</dt>
                    <dd className="tabular-mono mt-0.5 text-base font-bold text-[#116a43]">
                      91 / 100
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#4a5b52]">Shipped model weight</dt>
                    <dd className="tabular-mono mt-0.5 text-base font-bold text-[#16241d]">
                      86 KB ONNX
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-[#4a5b52]">
                  Outperforms keyword baseline (71/100, McNemar{" "}
                  <span className="tabular-mono">p = 0.0001</span>) across 5
                  languages.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsLimitationsOpen(true)}
                className="btn-tactile-paper inline-flex min-h-11 w-full items-center justify-center gap-2 px-4 py-2.5 text-sm sm:w-auto"
              >
                <Info className="h-4 w-4 text-[#116a43]" aria-hidden="true" />
                <span>Read Full System Boundaries</span>
              </button>
            </div>

            {/* Ruled Paper Checklist Artifact */}
            <div className="artifact-sheet ruled-paper min-w-0 p-4 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#16241d] pb-3">
                <span className="tabular-mono text-[11px] font-bold tracking-wide text-[#16241d] uppercase sm:text-xs">
                  FIELD PROTOCOL CHECKLIST · ELECTORAL ACT 2022
                </span>
                <span className="rubber-stamp rubber-stamp-verified shrink-0 text-[10px] sm:text-[11px]">
                  ACTIVE
                </span>
              </div>

              <ul className="artifact-checklist mt-4 divide-y divide-[#16241d]/12">
                {SAFEGUARD_ITEMS.map((item) => (
                  <li key={item.title}>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#16241d] sm:text-base">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#4a5b52] sm:text-sm">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Section 4: Rising-Height Workspace Escalation Ladder */}
        <section
          id="portals"
          className="border-b-2 border-[#16241d] bg-[#fbf9f3] py-10 sm:py-14"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-editorial text-2xl font-bold text-[#16241d] sm:text-4xl">
                Three workspaces, separated by mandate
              </h2>
              <p className="mt-2 text-sm text-[#4a5b52] sm:text-base">
                Observers, independent auditors, and CSO supervisors each work
                in a focused desk tailored to their exact role.
              </p>
            </div>

            <div className="workspace-ladder mt-8 sm:mt-10">
              {/* Rung 1: Field Observer App */}
              <div className="artifact-sheet-flat ladder-rung-1 flex min-w-0 flex-col justify-between bg-[#fbf9f3] p-5 sm:p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="tabular-mono text-xs font-bold text-[#4a5b52]">
                      DESK 01 · FIELD
                    </span>
                    <Camera
                      className="h-5 w-5 text-[#16241d]"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-editorial mt-3 text-xl font-bold text-[#16241d] sm:text-2xl">
                    Field Observer Capture
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4a5b52]">
                    Start anonymously with zero voter card or phone number,
                    auto-detect your polling unit across 36 states + FCT, blur
                    bystander faces offline, send 160-character SMS anchors, and
                    track report handling status.
                  </p>
                </div>
                <Link
                  href="/workbench?onboard=1"
                  className="btn-tactile-primary mt-6 flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 text-sm"
                >
                  <span>Open Field Capture</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {/* Rung 2: Forensic Verifier */}
              <div className="artifact-sheet-flat ladder-rung-2 flex min-w-0 flex-col justify-between bg-[#f3eee2] p-5 sm:p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="tabular-mono text-xs font-bold text-[#4a5b52]">
                      DESK 02 · PUBLIC AUDIT
                    </span>
                    <FileCheck2
                      className="h-5 w-5 text-[#116a43]"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-editorial mt-3 text-xl font-bold text-[#16241d] sm:text-2xl">
                    Independent Forensic Verifier
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4a5b52]">
                    Load a one-click sample dossier or any exported{" "}
                    <code className="tabular-mono bg-[#fbf9f3] px-1 py-0.5 text-xs">
                      .zeroeye.json
                    </code>{" "}
                    manifest to inspect all 8 SHA-256 Merkle leaves, Groth16
                    perimeter proofs, and ECDSA signatures offline in your
                    browser.
                  </p>
                </div>
                <Link
                  href="/verifier"
                  className="btn-tactile-paper mt-6 flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 text-sm"
                >
                  <span>Open Forensic Verifier</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {/* Rung 3: CSO Situation Room (Tallest, Escalated) */}
              <div className="artifact-sheet-flat ladder-rung-3 flex min-w-0 flex-col justify-between bg-[#fbf9f3] p-5 sm:p-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="tabular-mono text-xs font-bold text-[#116a43]">
                      DESK 03 · 2-OF-2 SIGN-OFF
                    </span>
                    <Users
                      className="h-5 w-5 text-[#116a43]"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-editorial mt-3 text-xl font-bold text-[#16241d] sm:text-2xl">
                    CSO Situation Room
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4a5b52]">
                    Severity-ranked incident triage queue powered by the trained
                    Track 5 ONNX model, dual-supervisor ECDSA co-signing gate,
                    and privacy-preserving logistics &amp; accessibility
                    analytics across polling units.
                  </p>
                  <div className="mt-4 border-t border-dashed border-[#16241d]/25 pt-3">
                    <span className="tabular-mono text-xs font-semibold text-[#116a43]">
                      Includes 1-click Demo Supervisor quick sign-in
                    </span>
                  </div>
                </div>
                <Link
                  href="/admin/situation-room"
                  className="btn-tactile-ink mt-6 flex min-h-11 items-center justify-center gap-2 px-4 py-2.5 text-sm"
                >
                  <span>Open Situation Room</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Section 5: Native <details> FAQ & System Boundaries */}
        <section id="faq" className="py-10 sm:py-14">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="font-editorial text-2xl font-bold text-[#16241d] sm:text-4xl">
              Straight answers on privacy and limits
            </h2>
            <p className="mt-2 text-sm text-[#4a5b52] sm:text-base">
              What ZeroEye verifies, what stays on your handset, and what
              requires human judgment.
            </p>

            <div className="mt-6 border-t-2 border-[#16241d] sm:mt-8">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.q}
                  className="artifact-faq border-b-2 border-[#16241d] bg-[#fbf9f3]/80 px-4 py-3.5 sm:px-5 sm:py-4"
                >
                  <summary className="flex min-h-11 items-center justify-between gap-4 text-left text-sm font-bold text-[#16241d] sm:text-base">
                    <span>{item.q}</span>
                    <Plus
                      className="faq-plus h-5 w-5 shrink-0 text-[#16241d]"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="mt-2 max-w-3xl pb-1 text-sm leading-relaxed text-[#4a5b52]">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Archival Colophon Footer */}
      <footer className="border-t-2 border-[#16241d] bg-[#fbf9f3]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#4a5b52] sm:px-6 sm:text-sm">
          <div>
            <strong className="font-editorial text-base text-[#16241d]">
              ZeroEye
            </strong>{" "}
            — Independent civic observation ledger. Synthetic &amp; public
            geo-boundary dataset only.
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <button
              type="button"
              onClick={() => setIsLimitationsOpen(true)}
              className="min-h-11 font-bold text-[#116a43] underline underline-offset-4 hover:text-[#16241d]"
            >
              System Boundaries
            </button>
            <Link
              href="/workbench"
              className="inline-flex min-h-11 items-center font-bold text-[#16241d] underline-offset-4 hover:text-[#116a43] hover:underline"
            >
              Field Workbench
            </Link>
            <Link
              href="/admin/situation-room"
              className="inline-flex min-h-11 items-center font-bold text-[#16241d] underline-offset-4 hover:text-[#116a43] hover:underline"
            >
              Situation Room
            </Link>
          </div>
        </div>
      </footer>

      <LimitationsModal
        isOpen={isLimitationsOpen}
        onClose={() => setIsLimitationsOpen(false)}
      />
    </div>
  );
}
