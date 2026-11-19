import { NextRequest, NextResponse } from "next/server";
import {
  filterPollingUnits,
  findNearestPollingUnits,
  getLgasForState,
  NIGERIAN_STATES,
  PUBLIC_POLLING_UNITS,
} from "@/lib/data/polling-units";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const state = searchParams.get("state") ?? undefined;
  const lga = searchParams.get("lga") ?? undefined;
  const query = searchParams.get("q") ?? undefined;
  const latParam = searchParams.get("lat");
  const lonParam = searchParams.get("lon");
  const limitParam = Number(searchParams.get("limit") ?? "3");

  // GPS nearest polling unit discovery (strictly matches registered PUs, never fabricates bounds)
  if (latParam !== null && lonParam !== null) {
    const lat = Number(latParam);
    const lon = Number(lonParam);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return NextResponse.json(
        { error: "Invalid lat/lon coordinates" },
        { status: 400 }
      );
    }
    const limit = Number.isFinite(limitParam)
      ? Math.max(1, Math.min(10, limitParam))
      : 3;
    const nearest = findNearestPollingUnits(lat, lon, limit);
    return NextResponse.json({
      nearest,
      totalRegistryCount: PUBLIC_POLLING_UNITS.length,
    });
  }

  const pollingUnits = filterPollingUnits({ state, lga, query });
  const lgas = state && state !== "ALL" ? getLgasForState(state) : [];

  return NextResponse.json({
    states: NIGERIAN_STATES,
    lgas,
    pollingUnits,
    totalRegistryCount: PUBLIC_POLLING_UNITS.length,
  });
}
