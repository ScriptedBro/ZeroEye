# ZeroEye Design System — Master Source of Truth

## 1. Aesthetic Direction & Domain Grounding
- **Product:** ZeroEye — Cryptographic Field Dossier & Situation Room Verification Ledger for Accredited Election Observers.
- **Visual Vernacular:** Swiss Archival Ledger (`#F6F8FA` / `#FFFFFF`) paired with a Precision Optical Rangefinder (`#11151C`). Designed for high legibility under bright outdoor daylight at polling units and long-shift legal review in civil society situation rooms.
- **Anti-Slop Guardrails (`frontend-design`):**
  - No dark-slate SaaS card soup (do not chop layout into identical floating rounded cards).
  - No tracked-out ALL-CAPS eyebrow labels above headings; use sentence case for all labels, headings, and actions.
  - No decorative middle-dot meta strings or spaced em-dash title fragments.
  - Spend visual boldness in one place: the dark **Optical Rangefinder & Cryptographic Seal Strip**, while keeping the surrounding ledger calm, structured, and high-contrast.

## 2. Color Tokens (WCAG AAA / AA Compliant)
- **Canvas Background (`--canvas`):** `#F5F7FA` (Cool Archival Alabaster)
- **Ledger Surface (`--surface`):** `#FFFFFF` (Pure Archival Paper)
- **Subtle Surface (`--surface-subtle`):** `#EDF1F7` (Tinted Ledger Row / Control Well)
- **Optical Rangefinder (`--optical-well`):** `#11151C` (Deep Matte Camera Housing)
- **Primary Ink (`--ink-primary`):** `#0F172A` (Contrast 16.8:1 on `#FFFFFF`)
- **Secondary Ink (`--ink-secondary`):** `#334155` (Contrast 9.8:1 on `#FFFFFF`)
- **Muted Ink (`--ink-muted`):** `#526077` (Contrast 6.1:1 on `#FFFFFF` — passes >4.5:1 normal text requirement)
- **Structural Hairline (`--border-hairline`):** `#DCE3EE`
- **Strong Control Boundary (`--border-control`):** `#8A99AD` (Meets >=3:1 non-text contrast requirement)
- **Civic Cobalt Primary (`--accent-civic`):** `#1E40AF` (Hover: `#1E3A8A`, Focus Ring: `#2563EB`)
- **Verified Forest (`--status-verified`):** `#0F6E4B` (Bg: `#ECFDF5`, Border: `#6EE7B7`)
- **Pending Review Amber (`--status-pending`):** `#9A4B06` (Bg: `#FFFBEB`, Border: `#FCD34D`)
- **Tamper Alert Crimson (`--status-tamper`):** `#B91C1C` (Bg: `#FEF2F2`, Border: `#FCA5A5`)

## 3. Typography (`ui-ux-pro-max` + `web-design-guidelines`)
- **Sans UI & Body (`--font-sans`):** `'Public Sans'`, `'Inter'`, `-apple-system`, `sans-serif` (Base 15px, line-height 1.5, measure < 75ch).
- **Editorial / Legal Headings (`--font-display`):** `'Newsreader'`, `Georgia`, `serif` (Used selectively for primary workspace titles and official Electoral Act citations; `text-wrap: balance`).
- **Cryptographic Telemetry (`--font-mono`):** `'Fira Code'`, `'JetBrains Mono'`, `monospace` with mandatory `font-variant-numeric: tabular-nums`.

## 4. Layout & Interaction Standards (`web-design-guidelines` + `pro-rules.md`)
- **Touch & Hit Targets:** Minimum `44px × 44px` (`min-h-11`) on interactive buttons, radio rows, and navigation links, with `touch-action: manipulation`.
- **Keyboard & Focus:** Explicit `:focus-visible` ring (`2px solid #2563EB`, `outline-offset: 2px`), skip-to-content link, and full keyboard navigation.
- **URL State Synchronization:** Workspace switches and selected dossier IDs sync with URL query parameters (`?view=...&dossier=...`).
- **Locale Formatting:** All timestamps and numbers formatted via `Intl.DateTimeFormat` and `Intl.NumberFormat`.
