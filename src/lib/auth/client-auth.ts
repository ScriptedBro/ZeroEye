import { AuthSession, SupervisorSignOff, UserRole } from "@/types/zeroeye";

export const USER_ROLES: readonly UserRole[] = [
  "OBSERVER",
  "SUPERVISOR",
  "AUDITOR",
  "ADMIN",
] as const;

export interface AccreditedIdentity {
  userId: string;
  name: string;
  organization: string;
  role: UserRole;
}

/**
 * Directory of accredited staff/demo identities.
 * SECURITY: Contains ZERO private keys. Cryptographic keys are generated as
 * non-extractable WebCrypto ECDSA P-256 keypairs on-device and only public JWKs
 * are ever transmitted or persisted.
 */
export const ACCREDITED_IDENTITIES: AccreditedIdentity[] = [
  {
    userId: "obs-ikeja-024",
    name: "Folashade Adeyemi",
    organization: "CLEEN Foundation",
    role: "OBSERVER",
  },
  {
    userId: "obs-kano-008",
    name: "Ibrahim Garba",
    organization: "CDD West Africa",
    role: "OBSERVER",
  },
  {
    userId: "obs-fct-011",
    name: "Ngozi Okafor",
    organization: "JDPC Abuja",
    role: "OBSERVER",
  },
  {
    userId: "SUP-YIAGA-104",
    name: "Dr. Amina Bello",
    organization: "Yiaga Africa",
    role: "SUPERVISOR",
  },
  {
    userId: "SUP-SITROOM-209",
    name: "Barr. Chidi Nwosu",
    organization: "CSO Situation Room",
    role: "SUPERVISOR",
  },
  {
    userId: "AUDITOR-EU-401",
    name: "Elena Vance",
    organization: "EU Election Observation Mission",
    role: "AUDITOR",
  },
  {
    userId: "ADMIN-SYS-001",
    name: "Tariq Danjuma",
    organization: "ZeroEye Situation Room Operations",
    role: "ADMIN",
  },
];

export function isValidPublicEcdsaP256Jwk(jwk: unknown): jwk is JsonWebKey {
  if (!jwk || typeof jwk !== "object") return false;
  const candidate = jwk as JsonWebKey;
  if ("d" in candidate && candidate.d !== undefined) {
    return false;
  }
  return (
    candidate.kty === "EC" &&
    candidate.crv === "P-256" &&
    typeof candidate.x === "string" &&
    candidate.x.length >= 32 &&
    typeof candidate.y === "string" &&
    candidate.y.length >= 32
  );
}

export function sessionToAuthHeader(session: AuthSession): string {
  return `Bearer ${session.token}`;
}

export function getSupervisorCanonicalPayload(
  dossierId: string,
  merkleRoot: string,
  supervisorId: string,
  signedAtIso: string
): string {
  return `${dossierId}||${merkleRoot}||${supervisorId}||${signedAtIso}`;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
}

export async function verifyEcdsaSignature(
  publicKeyJwk: JsonWebKey,
  signatureHex: string,
  dataString: string
): Promise<boolean> {
  if (!isValidPublicEcdsaP256Jwk(publicKeyJwk)) return false;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return false;
  try {
    const publicKey = await subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const signatureBytes = hexToBytes(signatureHex);
    return await subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      publicKey,
      signatureBytes as BufferSource,
      new TextEncoder().encode(dataString)
    );
  } catch {
    return false;
  }
}

export async function verifySupervisorSignOff(
  signOff: SupervisorSignOff,
  dossierId: string,
  merkleRoot: string
): Promise<boolean> {
  if (!signOff.publicKeyJwk || !signOff.signatureHex) {
    return false;
  }
  if (!isValidPublicEcdsaP256Jwk(signOff.publicKeyJwk)) {
    return false;
  }

  const signedTime = new Date(signOff.signedAtIso).getTime();
  if (isNaN(signedTime) || signedTime > Date.now() + 24 * 60 * 60 * 1000) {
    return false;
  }

  const canonical = getSupervisorCanonicalPayload(
    dossierId,
    merkleRoot,
    signOff.supervisorId,
    signOff.signedAtIso
  );

  return await verifyEcdsaSignature(
    signOff.publicKeyJwk,
    signOff.signatureHex,
    canonical
  );
}
