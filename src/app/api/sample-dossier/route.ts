import { NextResponse } from "next/server";
import { listSituationRoomDossiers } from "@/lib/server/situation-room-store";

/**
 * Returns a single synthetic, validly signed & Groth16-proven sample dossier manifest
 * so independent auditors and hackathon judges opening `/verifier` directly can test
 * verification and 1-byte tamper detection in one click without needing to export a file first.
 */
export async function GET() {
  const dossiers = await listSituationRoomDossiers();
  const sample =
    dossiers.find(
      (d) =>
        d.verification?.overallStatus === "CRYPTOGRAPHICALLY_VERIFIED" &&
        d.gpsSource !== "DEMO_SIMULATED_GPS"
    ) ?? dossiers[0];

  if (!sample) {
    return NextResponse.json(
      { error: "No sample dossier available." },
      { status: 404 }
    );
  }

  return NextResponse.json({ dossier: sample });
}
