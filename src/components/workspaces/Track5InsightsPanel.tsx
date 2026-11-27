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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 shadow-2xs">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-[#0F172A]">
            Track 5 Aggregated Logistics, Connectivity &amp; Accessibility Insights
          </h2>
          <p className="text-xs text-[#526077]">
            Computed from the {source}. Privacy suppression enforced: buckets with{" "}
            <span className="tabular-mono font-semibold text-[#0F172A]">
              n &lt; {privacySuppressionThresholdK}
            </span>{" "}
            reports are suppressed to protect reporter anonymity.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#6EE7B7] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#0F6E4B]">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>k-Anonymity ≥ {privacySuppressionThresholdK}</span>
        </span>
      </div>

      {/* Key Infrastructure & Inclusion Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
            <span>Offline / 2G Polling Units</span>
            <WifiOff className="h-4 w-4 text-[#9A4B06]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
            {pollingUnitsOverview.offlineOr2gPct}%
          </div>
          <div className="mt-1 text-[11px] text-[#526077]">
            {numberFormatter.format(pollingUnitsOverview.offlineOr2gUnits)} of{" "}
            {numberFormatter.format(pollingUnitsOverview.totalUnits)} units lack
            3G/4G — validating offline PWA + SMS anchor.
          </div>
        </div>

        <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
            <span>Inaccessible Venues</span>
            <ShieldCheck className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
            {pollingUnitsOverview.inaccessibleVenuePct}%
          </div>
          <div className="mt-1 text-[11px] text-[#526077]">
            {numberFormatter.format(pollingUnitsOverview.inaccessibleVenues)} of{" "}
            {numberFormatter.format(pollingUnitsOverview.totalUnits)} units lack
            step-free PWD access.
          </div>
        </div>

        <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
            <span>No Grid Power</span>
            <BarChart3 className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
            {pollingUnitsOverview.noGridPowerPct}%
          </div>
          <div className="mt-1 text-[11px] text-[#526077]">
            {numberFormatter.format(pollingUnitsOverview.noGridPowerUnits)} units
            rely on battery backup (elevated BVAS &amp; dusk risk).
          </div>
        </div>

        <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
            <span>Logistics Delay Model</span>
            <Truck className="h-4 w-4 text-[#0F6E4B]" aria-hidden="true" />
          </div>
          <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
            R² {logisticsModel.cvR2}
          </div>
          <div className="mt-1 text-[11px] text-[#526077]">
            5-fold CV MAE {logisticsModel.cvMaeHours} hrs across{" "}
            {logisticsModel.deliveriesEvaluated} synthetic deliveries.
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Incident Category Severity Table */}
        <section className="rounded-lg border border-[#DCE3EE] bg-white p-4 shadow-2xs lg:col-span-6">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Incident Severity Profile (Track 5 Starter Pack, n = 400)
          </h3>
          <p className="mt-0.5 text-xs text-[#526077]">
            Ranked by mean severity (0–4) used to calibrate ZeroEye&apos;s ONNX
            triage prioritization queue.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EE] bg-[#F5F7FA] text-[#334155]">
                  <th className="px-2.5 py-2 font-semibold">Category</th>
                  <th className="px-2.5 py-2 font-semibold">Reports</th>
                  <th className="px-2.5 py-2 font-semibold">Mean Sev.</th>
                  <th className="px-2.5 py-2 font-semibold">High (≥3)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EE]">
                {incidentCategorySeverity.map((row) => (
                  <tr key={row.category}>
                    <td className="tabular-mono px-2.5 py-2 font-medium text-[#0F172A]">
                      {row.category}
                    </td>
                    <td className="tabular-mono px-2.5 py-2 text-[#334155]">
                      {row.count}
                    </td>
                    <td className="tabular-mono px-2.5 py-2 font-semibold text-[#0F172A]">
                      <span
                        className={`rounded px-1.5 py-0.5 ${
                          row.meanSeverity >= 3.0
                            ? "bg-[#FEF2F2] text-[#B91C1C]"
                            : row.meanSeverity >= 2.0
                            ? "bg-[#FFFBEB] text-[#9A4B06]"
                            : "bg-[#ECFDF5] text-[#0F6E4B]"
                        }`}
                      >
                        {row.meanSeverity.toFixed(2)}
                      </span>
                    </td>
                    <td className="tabular-mono px-2.5 py-2 text-[#526077]">
                      {row.highSeverityCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Logistics Transit Delay Drivers (GradientBoostingRegressor) */}
        <section className="rounded-lg border border-[#DCE3EE] bg-white p-4 shadow-2xs lg:col-span-6">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Material Delivery Transit Delay Drivers ({logisticsModel.modelType})
          </h3>
          <p className="mt-0.5 text-xs text-[#526077]">
            Feature importances predicting material arrival transit hours from{" "}
            <code className="tabular-mono">logistics_deliveries_synthetic.csv</code>.
          </p>
          <div className="mt-3 space-y-2">
            {logisticsModel.featureImportances.map((fi) => (
              <div key={fi.feature} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="tabular-mono font-medium text-[#0F172A]">
                    {fi.feature}
                  </span>
                  <span className="tabular-mono text-[#526077]">
                    {(fi.importance * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDF1F7]">
                  <div
                    className="h-full rounded-full bg-[#1E40AF]"
                    style={{
                      width: `${Math.max(2, Math.round(fi.importance * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[#DCE3EE] pt-3 text-xs">
            {logisticsModel.bySettlement.map((s) => (
              <div
                key={s.settlement}
                className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-2.5"
              >
                <div className="font-semibold capitalize text-[#0F172A]">
                  {s.settlement} Deliveries ({s.deliveries})
                </div>
                <div className="tabular-mono mt-1 text-[11px] text-[#334155]">
                  Mean: {s.meanTransitHours}h • P90: {s.p90TransitHours}h
                </div>
                <div className="tabular-mono text-[11px] text-[#526077]">
                  Incomplete kits: {s.incompleteMaterialsPct}%
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* State-Level Accessibility & Connectivity Gaps */}
      <section className="rounded-lg border border-[#DCE3EE] bg-white p-4 shadow-2xs">
        <h3 className="text-sm font-semibold text-[#0F172A]">
          State-Level Accessibility &amp; Low-Connectivity Gaps (k ≥{" "}
          {privacySuppressionThresholdK} Aggregated)
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EE] bg-[#F5F7FA] text-[#334155]">
                <th className="px-2.5 py-2 font-semibold">State</th>
                <th className="px-2.5 py-2 font-semibold">Zone</th>
                <th className="px-2.5 py-2 font-semibold">Incidents</th>
                <th className="px-2.5 py-2 font-semibold">Mean Severity</th>
                <th className="px-2.5 py-2 font-semibold">Inaccessible Venues</th>
                <th className="px-2.5 py-2 font-semibold">Offline / 2G Units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EE]">
              {stateAccessibilityAndRisk.map((st) => (
                <tr key={st.state}>
                  <td className="px-2.5 py-2 font-semibold text-[#0F172A]">
                    {st.state}
                  </td>
                  <td className="px-2.5 py-2 text-[#526077]">{st.zone}</td>
                  <td className="tabular-mono px-2.5 py-2 text-[#334155]">
                    {st.incidentCount}
                  </td>
                  <td className="tabular-mono px-2.5 py-2 font-medium text-[#0F172A]">
                    {st.meanSeverity.toFixed(2)}
                  </td>
                  <td className="tabular-mono px-2.5 py-2 text-[#B91C1C]">
                    {st.inaccessibleVenuePct}%
                  </td>
                  <td className="tabular-mono px-2.5 py-2 text-[#9A4B06]">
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
