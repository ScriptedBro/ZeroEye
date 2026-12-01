"use client";

import React from "react";
import track5Insights from "@/lib/data/track5-insights.json";
import { BarChart3, Lock, ShieldCheck, Truck, WifiOff } from "lucide-react";

const numberFormatter = new Intl.NumberFormat("en-NG");

export function Track5InsightsPanel() {
  const {
    pollingUnitsOverview,
    incidentCategorySeverity,
    stateAccessibilityAndRisk,
    logisticsModel,
    privacySuppressionThresholdK,
    source,
  } = track5Insights;

  return (
    <div className="min-w-0 space-y-5">
      <div className="artifact-sheet-flat flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="tabular-mono text-[11px] font-bold tracking-wider text-[#4a5b52] uppercase">
            Track 5 Analytical Ledger
          </p>
          <h2 className="font-editorial text-xl font-bold text-[#16241d]">
            Aggregated Logistics, Connectivity &amp; Accessibility Insights
          </h2>
          <p className="mt-0.5 text-xs text-[#4a5b52]">
            Computed from the {source}. Privacy suppression enforced: buckets
            with{" "}
            <span className="tabular-mono font-bold text-[#16241d]">
              n &lt; {privacySuppressionThresholdK}
            </span>{" "}
            reports are suppressed to protect reporter anonymity.
          </p>
        </div>
        <span className="rubber-stamp rubber-stamp-verified inline-flex items-center gap-1.5 text-[11px]">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>k-Anonymity ≥ {privacySuppressionThresholdK}</span>
        </span>
      </div>

      {/* Key Infrastructure & Inclusion Metrics */}
      <div className="grid border-2 border-[#16241d] bg-[#fbf9f3] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x-2 lg:divide-[#16241d]">
        <div className="border-b-2 border-[#16241d] p-4 lg:border-b-0">
          <div className="flex items-center justify-between text-xs font-bold text-[#4a5b52]">
            <span>Offline / 2G Polling Units</span>
            <WifiOff className="h-4 w-4 text-[#965307]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#16241d]">
            {pollingUnitsOverview.offlineOr2gPct}%
          </div>
          <div className="mt-1 text-xs text-[#4a5b52]">
            {numberFormatter.format(pollingUnitsOverview.offlineOr2gUnits)} of{" "}
            {numberFormatter.format(pollingUnitsOverview.totalUnits)} units lack
            3G/4G — validating offline PWA + SMS anchor.
          </div>
        </div>

        <div className="border-b-2 border-[#16241d] p-4 lg:border-b-0">
          <div className="flex items-center justify-between text-xs font-bold text-[#4a5b52]">
            <span>Inaccessible Venues</span>
            <ShieldCheck className="h-4 w-4 text-[#b82522]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#16241d]">
            {pollingUnitsOverview.inaccessibleVenuePct}%
          </div>
          <div className="mt-1 text-xs text-[#4a5b52]">
            {numberFormatter.format(pollingUnitsOverview.inaccessibleVenues)} of{" "}
            {numberFormatter.format(pollingUnitsOverview.totalUnits)} units lack
            step-free PWD access.
          </div>
        </div>

        <div className="border-b-2 border-[#16241d] p-4 sm:border-b-0">
          <div className="flex items-center justify-between text-xs font-bold text-[#4a5b52]">
            <span>No Grid Power</span>
            <BarChart3 className="h-4 w-4 text-[#16241d]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#16241d]">
            {pollingUnitsOverview.noGridPowerPct}%
          </div>
          <div className="mt-1 text-xs text-[#4a5b52]">
            {numberFormatter.format(pollingUnitsOverview.noGridPowerUnits)} units
            rely on battery backup (elevated BVAS &amp; dusk risk).
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-xs font-bold text-[#4a5b52]">
            <span>Logistics Delay Model</span>
            <Truck className="h-4 w-4 text-[#116a43]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#16241d]">
            R² {logisticsModel.cvR2}
          </div>
          <div className="mt-1 text-xs text-[#4a5b52]">
            5-fold CV MAE {logisticsModel.cvMaeHours} hrs across{" "}
            {logisticsModel.deliveriesEvaluated} synthetic deliveries.
          </div>
        </div>
      </div>

      <div className="grid min-w-0 gap-5 lg:grid-cols-12">
        {/* Incident Category Severity Table */}
        <section className="artifact-sheet-flat min-w-0 p-4 sm:p-5 lg:col-span-6">
          <h3 className="font-editorial text-lg font-bold text-[#16241d]">
            Incident Severity Profile (Track 5 Starter Pack, n = 400)
          </h3>
          <p className="mt-0.5 text-xs text-[#4a5b52]">
            Ranked by mean severity (0–4) used to calibrate ZeroEye&apos;s ONNX
            triage prioritization queue.
          </p>
          <div className="mt-3 max-w-full overflow-x-auto border-2 border-[#16241d]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#16241d] bg-[#f3eee2] text-[#16241d]">
                  <th className="px-2.5 py-2 font-bold">Category</th>
                  <th className="px-2.5 py-2 font-bold">Reports</th>
                  <th className="px-2.5 py-2 font-bold">Mean Sev.</th>
                  <th className="px-2.5 py-2 font-bold">High (≥3)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#16241d]/18 bg-[#fbf9f3]">
                {incidentCategorySeverity.map((row) => (
                  <tr key={row.category}>
                    <td className="tabular-mono px-2.5 py-2 font-semibold text-[#16241d]">
                      {row.category}
                    </td>
                    <td className="tabular-mono px-2.5 py-2 text-[#4a5b52]">
                      {row.count}
                    </td>
                    <td className="tabular-mono px-2.5 py-2 font-bold">
                      <span
                        className={`border px-1.5 py-0.5 ${
                          row.meanSeverity >= 3.0
                            ? "border-[#b82522] bg-[#fdeceb] text-[#b82522]"
                            : row.meanSeverity >= 2.0
                            ? "border-[#965307] bg-[#fdf4db] text-[#965307]"
                            : "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                        }`}
                      >
                        {row.meanSeverity.toFixed(2)}
                      </span>
                    </td>
                    <td className="tabular-mono px-2.5 py-2 text-[#4a5b52]">
                      {row.highSeverityCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Logistics Transit Delay Drivers (GradientBoostingRegressor) */}
        <section className="artifact-sheet-flat min-w-0 p-4 sm:p-5 lg:col-span-6">
          <h3 className="font-editorial text-lg font-bold text-[#16241d]">
            Material Delivery Transit Delay Drivers ({logisticsModel.modelType})
          </h3>
          <p className="mt-0.5 text-xs text-[#4a5b52]">
            Feature importances predicting material arrival transit hours from{" "}
            <code className="tabular-mono bg-[#f3eee2] px-1">
              logistics_deliveries_synthetic.csv
            </code>
            .
          </p>
          <div className="mt-4 space-y-2.5">
            {logisticsModel.featureImportances.map((fi) => (
              <div key={fi.feature} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular-mono truncate font-bold text-[#16241d]">
                    {fi.feature}
                  </span>
                  <span className="tabular-mono shrink-0 font-semibold text-[#4a5b52]">
                    {(fi.importance * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden border border-[#16241d] bg-[#f3eee2]">
                  <div
                    className="h-full bg-[#116a43]"
                    style={{
                      width: `${Math.max(2, Math.round(fi.importance * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 border-t-2 border-dashed border-[#16241d]/25 pt-4 text-xs sm:grid-cols-2">
            {logisticsModel.bySettlement.map((s) => (
              <div
                key={s.settlement}
                className="border-2 border-[#16241d] bg-[#f3eee2] p-3"
              >
                <div className="font-bold capitalize text-[#16241d]">
                  {s.settlement} Deliveries ({s.deliveries})
                </div>
                <div className="tabular-mono mt-1 text-[11px] font-semibold text-[#16241d]">
                  Mean: {s.meanTransitHours}h • P90: {s.p90TransitHours}h
                </div>
                <div className="tabular-mono text-[11px] text-[#4a5b52]">
                  Incomplete kits: {s.incompleteMaterialsPct}%
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* State-Level Accessibility & Connectivity Gaps */}
      <section className="artifact-sheet-flat min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-editorial text-lg font-bold text-[#16241d]">
            State-Level Accessibility &amp; Low-Connectivity Gaps (k ≥{" "}
            {privacySuppressionThresholdK} Aggregated)
          </h3>
          <span className="tabular-mono text-[11px] text-[#4a5b52] sm:hidden">
            Swipe table →
          </span>
        </div>
        <div className="mt-3 max-w-full overflow-x-auto border-2 border-[#16241d]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b-2 border-[#16241d] bg-[#f3eee2] text-[#16241d]">
                <th className="px-3 py-2 font-bold">State</th>
                <th className="px-3 py-2 font-bold">Zone</th>
                <th className="px-3 py-2 font-bold">Incidents</th>
                <th className="px-3 py-2 font-bold">Mean Severity</th>
                <th className="px-3 py-2 font-bold">Inaccessible Venues</th>
                <th className="px-3 py-2 font-bold">Offline / 2G Units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16241d]/18 bg-[#fbf9f3]">
              {stateAccessibilityAndRisk.map((st) => (
                <tr key={st.state}>
                  <td className="px-3 py-2 font-bold text-[#16241d]">
                    {st.state}
                  </td>
                  <td className="px-3 py-2 text-[#4a5b52]">{st.zone}</td>
                  <td className="tabular-mono px-3 py-2 text-[#16241d]">
                    {st.incidentCount}
                  </td>
                  <td className="tabular-mono px-3 py-2 font-bold text-[#16241d]">
                    {st.meanSeverity.toFixed(2)}
                  </td>
                  <td className="tabular-mono px-3 py-2 font-semibold text-[#b82522]">
                    {st.inaccessibleVenuePct}%
                  </td>
                  <td className="tabular-mono px-3 py-2 font-semibold text-[#965307]">
                    {st.lowConnectivityPct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
