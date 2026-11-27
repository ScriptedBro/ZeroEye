"use client";

import React, { useState } from "react";
import Link from "next/link";
import { LimitationsModal } from "./LimitationsModal";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  Globe,
  Info,
  Lock,
  MapPin,
  Radio,
  Shield,
  ShieldCheck,
  Users,
} from "lucide-react";

export function LandingPage() {
  const [isLimitationsOpen, setIsLimitationsOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F7FA] text-[#0F172A]">
      {/* Masthead */}
      <header className="sticky top-0 z-30 border-b border-[#DCE3EE] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#11151C] text-white shadow-xs">
              <Shield className="h-5 w-5 text-[#60A5FA]" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <span
                translate="no"
                className="font-editorial block text-lg font-semibold tracking-tight text-[#0F172A]"
              >
                ZeroEye
              </span>
              <span className="block text-[11px] font-medium text-[#526077]">
                Verifiable Civic Witness Ledger
              </span>
            </div>
          </Link>

          <nav
            aria-label="Landing page sections"
            className="hidden items-center gap-6 text-xs font-semibold text-[#334155] md:flex"
          >
            <a href="#how-it-works" className="py-2 hover:text-[#1E40AF]">
              How it works
            </a>
            <a href="#safeguards" className="py-2 hover:text-[#1E40AF]">
              Field safeguards
            </a>
            <a href="#portals" className="py-2 hover:text-[#1E40AF]">
              Role portals
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsLimitationsOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
            >
              <Info className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
              <span className="hidden sm:inline">System Boundaries</span>
            </button>
            <Link
              href="/workbench?view=capture&onboard=1"
              className="flex min-h-11 items-center gap-1.5 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E3A8A]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Launch Workbench</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="main-workspace" className="flex-1">
        {/* Hero Section: Swiss Archival Ledger + Single Bold Optical Rangefinder */}
        <section className="border-b border-[#DCE3EE] bg-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-16">
            {/* Left 7 Columns: Editorial Thesis */}
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-flex flex-wrap items-center gap-2 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-1.5 text-xs font-medium text-[#334155]">
                <span className="h-2 w-2 rounded-full bg-[#0F6E4B]" aria-hidden="true" />
                <span>Offline-first PWA for accredited election observers</span>
              </div>

              <h1 className="font-editorial text-3xl leading-tight font-semibold tracking-tight text-[#0F172A] sm:text-4xl lg:text-[2.75rem]">
                Tamper-evident election observation that protects observers and
                works without internet.
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-[#334155] sm:text-base">
                ZeroEye lets field observers capture polling-unit evidence,
                redact bystander faces and voter cards on-device, prove they
                were inside the polling-unit perimeter without ever exporting
                GPS coordinates, and anchor reports over 160-character SMS when
                broadband fails.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/workbench?view=capture&onboard=1"
                  className="flex min-h-11 items-center gap-2 rounded-md bg-[#1E40AF] px-5 py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E3A8A] sm:text-sm"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Start Field Observation</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>

                <Link
                  href="/verifier"
                  className="flex min-h-11 items-center gap-2 rounded-md border border-[#8A99AD] bg-white px-5 py-3 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7] sm:text-sm"
                >
                  <FileCheck2 className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                  <span>Verify a Dossier Manifest</span>
                </Link>
              </div>

              {/* Compact Trust Strip */}
              <dl className="grid grid-cols-2 gap-4 border-t border-[#DCE3EE] pt-5 sm:grid-cols-3">
                <div>
                  <dt className="text-[11px] font-medium text-[#526077]">
                    Location Privacy
                  </dt>
                  <dd className="mt-0.5 text-xs font-semibold text-[#0F172A]">
                    Zero GPS coordinates exported
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[#526077]">
                    Publication Gate
                  </dt>
                  <dd className="mt-0.5 text-xs font-semibold text-[#0F172A]">
                    2-of-2 CSO supervisor signatures
                  </dd>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <dt className="text-[11px] font-medium text-[#526077]">
                    Supported Languages
                  </dt>
                  <dd className="mt-0.5 text-xs font-semibold text-[#0F172A]">
                    EN, Pidgin, Hausa, Yoruba, Igbo
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right 5 Columns: The Single Bold Dark Optical Rangefinder Housing */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-lg border border-[#DCE3EE] bg-[#11151C] text-white shadow-lg">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full bg-[#34D399]"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-white">
                      Optical Rangefinder &amp; Cryptographic Seal
                    </span>
                  </div>
                  <span className="tabular-mono rounded bg-white/10 px-2 py-0.5 text-[11px] text-slate-300">
                    Offline Ready
                  </span>
                </div>

                <div className="space-y-3 p-5">
                  <div className="rounded-md border border-white/10 bg-[#151A24] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-white">
                        <EyeOff
                          className="h-4 w-4 text-[#38BDF8]"
                          aria-hidden="true"
                        />
                        1. On-Device PII Redaction
                      </span>
                      <span className="tabular-mono text-[11px] text-[#34D399]">
                        Frozen Frame
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      Snap photo, freeze the frame, and drag pixelation masks
                      over bystander faces or voter cards before export.
                    </p>
                  </div>

                  <div className="rounded-md border border-white/10 bg-[#151A24] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-white">
                        <MapPin
                          className="h-4 w-4 text-[#60A5FA]"
                          aria-hidden="true"
                        />
                        2. Zero-Knowledge Perimeter Proof
                      </span>
                      <span className="tabular-mono text-[11px] text-[#34D399]">
                        150m Bounds
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      Browser-side Groth16 circuit proves presence inside the
                      designated polling unit with Sybil-resistant nullifiers.
                    </p>
                  </div>

                  <div className="rounded-md border border-white/10 bg-[#151A24] p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-white">
                        <Lock
                          className="h-4 w-4 text-[#34D399]"
                          aria-hidden="true"
                        />
                        3. 8-Leaf SHA-256 Merkle Seal
                      </span>
                      <span className="tabular-mono text-[11px] text-slate-300">
                        ECDSA P-256
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      Binds redacted media, voice notes, and motion liveness so
                      a single altered byte triggers an immediate tamper alert.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0D1117] px-4 py-3 text-[11px] text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Radio className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                    <span>160-char GSM SMS Timestamp Anchor</span>
                  </span>
                  <span className="tabular-mono text-[#34D399]">ZE:v1</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works: 3-Step Workflow */}
        <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="font-editorial text-2xl font-semibold text-[#0F172A]">
              From polling unit to verified observatory in three steps
            </h2>
            <p className="mt-1.5 text-sm text-[#526077]">
              Designed for bright outdoor daylight, constrained Android handsets,
              and intermittent mobile networks.
            </p>
          </div>

          <div className="mt-6 grid divide-y divide-[#DCE3EE] overflow-hidden rounded-lg border border-[#DCE3EE] bg-white lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            <div className="p-6">
              <div className="tabular-mono inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#EFF6FF] text-xs font-bold text-[#1E40AF]">
                01
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Pre-Flight &amp; Frozen-Frame Capture
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
                Observers confirm their assigned polling unit and grant camera,
                GPS, and motion permissions once before polls open. Snap a
                still frame, drag privacy masks over faces or PVC VINs, and
                dictate notes in their preferred local language.
              </p>
            </div>

            <div className="p-6">
              <div className="tabular-mono inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#EFF6FF] text-xs font-bold text-[#1E40AF]">
                02
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Local Encryption &amp; SMS Anchor
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
                Every observation is sealed on-device and saved in an encrypted
                local outbox. If mobile broadband is down, one tap opens an
                SMS pre-filled with a 160-character timestamp lock so full
                media can sync later without losing evidentiary timing.
              </p>
            </div>

            <div className="p-6">
              <div className="tabular-mono inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#EFF6FF] text-xs font-bold text-[#1E40AF]">
                03
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Dual-Supervisor Review &amp; Audit
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
                Situation Room supervisors triage incoming dossiers—prioritizing
                low-confidence AI flags—and apply two distinct cryptographic
                signatures before publication. Independent auditors can verify
                any exported JSON manifest offline.
              </p>
            </div>
          </div>
        </section>

        {/* Field Safeguards & Electoral Act Mandate */}
        <section
          id="safeguards"
          className="border-y border-[#DCE3EE] bg-white py-12"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <h2 className="font-editorial text-2xl font-semibold text-[#0F172A]">
                  Built for civic accountability, not automated adjudication
                </h2>
                <p className="mt-1.5 text-sm text-[#526077]">
                  Strictly decision-support infrastructure aligned with the
                  Electoral Act 2022 and zero live electoral server touchpoints.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLimitationsOpen(true)}
                className="flex min-h-11 items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
              >
                <Info className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                <span>Read Full System Boundaries</span>
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-5">
                <Globe className="h-5 w-5 text-[#1E40AF]" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">
                  5 Nigerian Languages
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  Voice dictation and on-device triage across English, Nigerian
                  Pidgin, Hausa, Yoruba, and Igbo with automatic English
                  translation for situation rooms.
                </p>
              </div>

              <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-5">
                <ShieldCheck
                  className="h-5 w-5 text-[#0F6E4B]"
                  aria-hidden="true"
                />
                <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">
                  Honest AI Confidence Gating
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  When low-light capture or constrained device memory drops
                  confidence, ZeroEye flags mandatory human review instead of
                  guessing.
                </p>
              </div>

              <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-5">
                <Users className="h-5 w-5 text-[#1E40AF]" aria-hidden="true" />
                <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">
                  Dual-Supervisor Gate
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  No observation is published until two distinct accredited CSO
                  supervisors cryptographically co-sign the dossier.
                </p>
              </div>

              <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-5">
                <CheckCircle2
                  className="h-5 w-5 text-[#0F6E4B]"
                  aria-hidden="true"
                />
                <h3 className="mt-3 text-sm font-semibold text-[#0F172A]">
                  Neutral Procedural Taxonomy
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  Reports classify observable events (Form EC8A posting, BVAS
                  issues, logistics delays, accessibility) without ever
                  declaring election outcomes.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Role Entry Portals */}
        <section id="portals" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <h2 className="font-editorial text-2xl font-semibold text-[#0F172A]">
            Choose your workspace
          </h2>
          <p className="mt-1 text-sm text-[#526077]">
            Each role sees only the tools relevant to its operational mandate.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <Camera className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                  Field Observer App
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  Verify your identity on-device (Zero-PII PVC/VIN or CSO
                  Accreditation Code), auto-detect your polling unit across all
                  36 states + FCT, auto-redact faces via offline ONNX UltraFace,
                  record multilingual notes, and send 160-character SMS anchors.
                </p>
              </div>
              <Link
                href="/workbench?onboard=1"
                className="mt-5 flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
              >
                <span>Open Field Capture</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#ECFDF5] text-[#0F6E4B]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                  CSO Situation Room
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  Severity-ranked incident triage queue powered by the trained
                  Track 5 ONNX model, dual-supervisor ECDSA sign-off gate, and
                  privacy-preserving Track 5 logistics &amp; accessibility
                  insights.
                </p>
              </div>
              <Link
                href="/admin/situation-room"
                className="mt-5 flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[#0F6E4B] bg-[#ECFDF5] px-4 py-2 text-xs font-semibold text-[#0F6E4B] transition-colors hover:bg-[#D1FAE5]"
              >
                <span>Open Situation Room</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-[#DCE3EE] bg-white p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <FileCheck2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                  Independent Forensic Verifier
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                  Load any exported{" "}
                  <code className="tabular-mono">.zeroeye.json</code> manifest
                  to inspect all 8 Merkle leaves and independently verify its
                  Groth16 location proof, Polling Unit bounds, and ECDSA
                  signature in your browser.
                </p>
              </div>
              <Link
                href="/verifier"
                className="mt-5 flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
              >
                <span>Open Forensic Verifier</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#DCE3EE] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[#526077] sm:px-6">
          <div>
            <strong className="text-[#0F172A]">ZeroEye</strong> — Independent
            civic observation ledger. Synthetic &amp; public geo-boundary
            dataset only.
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setIsLimitationsOpen(true)}
              className="min-h-11 font-semibold text-[#1E40AF] underline underline-offset-2"
            >
              System Boundaries
            </button>
            <Link
              href="/workbench"
              className="min-h-11 inline-flex items-center font-semibold text-[#0F172A] hover:text-[#1E40AF]"
            >
              Workbench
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
