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
  publicKeyJwk?: JsonWebKey;
  privateKeyJwk?: JsonWebKey;
}

// Pre-seeded cryptographic keypairs for accredited supervisors
export const ACCREDITED_SUPERVISOR_KEYS: Record<
  string,
  { pub: JsonWebKey; priv: JsonWebKey }
> = {
  "SUP-YIAGA-104": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "ujFWrDR4ZpGBTqAThyxz24ZsUDQz6k9JKaUTtiMB_60",
      y: "CkeXwaO_WEivJ5BUqH2SoS1vqLBjunHqiX-noVRBpS8",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "ujFWrDR4ZpGBTqAThyxz24ZsUDQz6k9JKaUTtiMB_60",
      y: "CkeXwaO_WEivJ5BUqH2SoS1vqLBjunHqiX-noVRBpS8",
      crv: "P-256",
      d: "o5vE0dx6T6RYRwB5GTrn6iRn696OuhUDxWwegrAdaA4",
    },
  },
  "SUP-SITROOM-209": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "nezg2n-Ji3qBbXE8SR8HvRT_j-1ustlJVZ_pCJudhQU",
      y: "DxxlpPeOrxM2ADtuom8KHxWnP5sGwI8mcA2D5LfKC_U",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "nezg2n-Ji3qBbXE8SR8HvRT_j-1ustlJVZ_pCJudhQU",
      y: "DxxlpPeOrxM2ADtuom8KHxWnP5sGwI8mcA2D5LfKC_U",
      crv: "P-256",
      d: "TG-dB3xyQNKIA4JaV4UAC5C75ml00KM1s69DFUnYw9w",
    },
  },
};

// Pre-seeded cryptographic keypairs for accredited election observers (ECDSA P-256)
export const ACCREDITED_OBSERVER_KEYS: Record<
  string,
  { pub: JsonWebKey; priv: JsonWebKey }
> = {
  "obs-ikeja-024": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "_egaw2jP4CUYxepzdC0RrSEB54YBs9IvgOmQzGX4OXo",
      y: "rdh5Oh0aCgD3ArXiHKpLHfL0oTjfFclfbo6mnAwof0w",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "_egaw2jP4CUYxepzdC0RrSEB54YBs9IvgOmQzGX4OXo",
      y: "rdh5Oh0aCgD3ArXiHKpLHfL0oTjfFclfbo6mnAwof0w",
      crv: "P-256",
      d: "3nimYDKOLkJOf78lzvNM6ss_f-xoJy_rWUJQ9xUuYuI",
    },
  },
  "obs-kano-008": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "vXj5Y3HJCBUyZSi9fB40GNbTvobo-juYomoT6YSVGkw",
      y: "2joZWK2Xbfa4fg1mng3IEoe18IuuB9p3n1f0VzDVj2A",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "vXj5Y3HJCBUyZSi9fB40GNbTvobo-juYomoT6YSVGkw",
      y: "2joZWK2Xbfa4fg1mng3IEoe18IuuB9p3n1f0VzDVj2A",
      crv: "P-256",
      d: "njvwfpAXXmzNB5CmyEBXeH4ATVUk4BoRFumColODILk",
    },
  },
  "obs-fct-011": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "iNFuxPRoP1HBie6VIeoyVieBl0e9BoIZzLcbac352as",
      y: "87J7HjvRtujtd1XuAG5FT6ngTwlNP5htLdeEHTdVqlQ",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "iNFuxPRoP1HBie6VIeoyVieBl0e9BoIZzLcbac352as",
      y: "87J7HjvRtujtd1XuAG5FT6ngTwlNP5htLdeEHTdVqlQ",
      crv: "P-256",
      d: "ZAmlo8sd6xZC6st_qqtqS5Md-Mjme4rzNcF4dk-Q0bs",
    },
  },
};

export const ACCREDITED_IDENTITIES: AccreditedIdentity[] = [
  {
    userId: "obs-ikeja-024",
    name: "Folashade Adeyemi",
    organization: "CLEEN Foundation",
    role: "OBSERVER",
    publicKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-ikeja-024"].pub,
    privateKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-ikeja-024"].priv,
  },
  {
    userId: "obs-kano-008",
    name: "Ibrahim Garba",
    organization: "CDD West Africa",
    role: "OBSERVER",
    publicKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-kano-008"].pub,
    privateKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-kano-008"].priv,
  },
  {
    userId: "obs-fct-011",
    name: "Ngozi Okafor",
    organization: "JDPC Abuja",
    role: "OBSERVER",
    publicKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-fct-011"].pub,
    privateKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-fct-011"].priv,
  },
  {
    userId: "SUP-YIAGA-104",
    name: "Dr. Amina Bello",
    organization: "Yiaga Africa",
    role: "SUPERVISOR",
    publicKeyJwk: ACCREDITED_SUPERVISOR_KEYS["SUP-YIAGA-104"].pub,
    privateKeyJwk: ACCREDITED_SUPERVISOR_KEYS["SUP-YIAGA-104"].priv,
  },
  {
    userId: "SUP-SITROOM-209",
    name: "Barr. Chidi Nwosu",
    organization: "CSO Situation Room",
    role: "SUPERVISOR",
    publicKeyJwk: ACCREDITED_SUPERVISOR_KEYS["SUP-SITROOM-209"].pub,
    privateKeyJwk: ACCREDITED_SUPERVISOR_KEYS["SUP-SITROOM-209"].priv,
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

/**
 * Checks whether an ECDSA public key belongs to a recognized accredited observer.
 */
export function isAccreditedObserverKey(
  publicKeyJwk: JsonWebKey | null | undefined,
  expectedObserverId?: string
): { accredited: boolean; observerId?: string } {
  if (!publicKeyJwk || !publicKeyJwk.x || !publicKeyJwk.y) {
    return { accredited: false };
  }
  if (expectedObserverId) {
    const expected = ACCREDITED_OBSERVER_KEYS[expectedObserverId];
    if (expected && expected.pub.x === publicKeyJwk.x && expected.pub.y === publicKeyJwk.y) {
      return { accredited: true, observerId: expectedObserverId };
    }
    return { accredited: false };
  }
  for (const [id, keys] of Object.entries(ACCREDITED_OBSERVER_KEYS)) {
    if (keys.pub.x === publicKeyJwk.x && keys.pub.y === publicKeyJwk.y) {
      return { accredited: true, observerId: id };
    }
  }
  return { accredited: false };
}

/**
 * Gets accredited observer keypair by ID.
 */
export function getAccreditedObserverKey(
  observerId: string
): { pub: JsonWebKey; priv: JsonWebKey } | null {
  return ACCREDITED_OBSERVER_KEYS[observerId] || null;
}

/**
 * Creates a mock or genuine authenticated session token according to PROJECT.md § 1.
 */
export function createSessionToken({
  userId = "obs-ikeja-024",
  name = "Folashade Adeyemi",
  organization = "CLEEN Foundation",
  role = "OBSERVER",
  expiresInSeconds = 3600,
}: {
  userId?: string;
  name?: string;
  organization?: string;
  role?: UserRole;
  expiresInSeconds?: number;
} = {}): AuthSession {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  const payload = {
    userId,
    name,
    organization,
    role,
    expiresAt,
  };
  const token = `zeroeye_jwt_${Buffer.from(JSON.stringify(payload)).toString("base64")}`;
  return {
    ...payload,
    token,
  };
}

// Alias matching auth-test-utils
export const createMockSession = createSessionToken;

/**
 * Formats a session into an HTTP Authorization header value.
 */
export function sessionToAuthHeader(session: AuthSession): string {
  return `Bearer ${session.token}`;
}

/**
 * Parses and verifies an auth header according to PROJECT.md contract.
 */
export function parseAuthHeader(headerValue: string | null | undefined): AuthSession | null {
  if (!headerValue || typeof headerValue !== "string") {
    return null;
  }
  if (!headerValue.startsWith("Bearer ")) {
    return null;
  }
  const token = headerValue.slice(7);
  if (!token.startsWith("zeroeye_jwt_")) {
    return null;
  }
  try {
    const raw = Buffer.from(token.slice("zeroeye_jwt_".length), "base64").toString("utf-8");
    const session = JSON.parse(raw);
    if (!session.userId || !session.role || !session.expiresAt) {
      return null;
    }
    // Unknown or invalid roles are rejected
    if (!USER_ROLES.includes(session.role)) {
      return null;
    }
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      return null; // Expired
    }
    return { ...session, token };
  } catch {
    return null;
  }
}

export const verifyAuthHeader = parseAuthHeader;

/**
 * Extracts and verifies auth session from Request, Headers, or NextRequest.
 * Supports Authorization: Bearer <token> or x-zeroeye-auth-token.
 */
export function verifyRequestAuth(req: Request | { headers: Headers } | Headers | null | undefined): AuthSession | null {
  if (!req) return null;
  let headers: Headers;
  if ("headers" in req) {
    headers = req.headers as Headers;
  } else if (typeof (req as Headers).get === "function") {
    headers = req as Headers;
  } else {
    return null;
  }

  const authHeader = headers.get("authorization") || headers.get("Authorization");
  if (authHeader) {
    const session = parseAuthHeader(authHeader);
    if (session) return session;
  }

  const customToken = headers.get("x-zeroeye-auth-token");
  if (customToken) {
    const formatted = customToken.startsWith("Bearer ") ? customToken : `Bearer ${customToken}`;
    const session = parseAuthHeader(formatted);
    if (session) return session;
  }

  return null;
}

export interface RoleCheckResult {
  allowed: boolean;
  status: number;
  error?: string;
}

/**
 * Evaluates role permission. Returns status 200, 401, or 403.
 */
export function checkRoleAllowed(
  session: AuthSession | null | undefined,
  allowedRoles: UserRole[]
): RoleCheckResult {
  if (!session) {
    return {
      allowed: false,
      status: 401,
      error: "Unauthenticated: Missing or invalid token",
    };
  }
  if (!USER_ROLES.includes(session.role as UserRole)) {
    return {
      allowed: false,
      status: 403,
      error: `Forbidden: Unknown role ${session.role}`,
    };
  }
  if (!allowedRoles.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: `Forbidden: Role ${session.role} not permitted`,
    };
  }
  return { allowed: true, status: 200 };
}

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "AuthError";
  }
}

/**
 * Requires role or throws AuthError with 401 or 403.
 */
export function requireRole(
  session: AuthSession | null | undefined,
  allowedRoles: UserRole[]
): AuthSession {
  const check = checkRoleAllowed(session, allowedRoles);
  if (!check.allowed) {
    throw new AuthError(check.status, check.error ?? "Unauthorized");
  }
  return session!;
}

// ----------------------------------------------------------------------------
// Cryptographic Supervisor Sign-Off Primitives (WebCrypto ECDSA P-256)
// ----------------------------------------------------------------------------

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Verifies an ECDSA P-256 signature using JWK public key.
 */
export async function verifyEcdsaSignature(
  publicKeyJwk: JsonWebKey,
  signatureHex: string,
  dataString: string
): Promise<boolean> {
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

/**
 * Signs dataString with ECDSA P-256 private key JWK.
 */
export async function signWithEcdsaJwk(
  privateKeyJwk: JsonWebKey,
  dataString: string
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto is not available");
  }
  const privateKey = await subtle.importKey(
    "jwk",
    privateKeyJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    new TextEncoder().encode(dataString)
  );
  return `0x${bytesToHex(new Uint8Array(signatureBuffer))}`;
}

/**
 * Constructs canonical supervisor signing payload.
 * Format: dossierId||merkleRoot||supervisorId||signedAtIso
 */
export function getSupervisorCanonicalPayload(
  dossierId: string,
  merkleRoot: string,
  supervisorId: string,
  signedAtIso: string
): string {
  return `${dossierId}||${merkleRoot}||${supervisorId}||${signedAtIso}`;
}

/**
 * Verifies a supervisor sign-off cryptographically against canonical payloads:
 * Checks signature against:
 * 1) signOff.canonicalPayload (if provided and references dossierId and merkleRoot)
 * 2) `${dossierId}||${merkleRoot}||${signOff.supervisorId}||${signOff.signedAtIso}`
 * 3) `${dossierId}:${merkleRoot}`
 */
export async function verifySupervisorSignOff(
  signOff: SupervisorSignOff,
  dossierId: string,
  merkleRoot: string
): Promise<boolean> {
  if (!signOff.publicKeyJwk || !signOff.signatureHex) {
    return false;
  }

  // Check timestamp: reject signatures from the distant future (> 24 hours ahead)
  const signedTime = new Date(signOff.signedAtIso).getTime();
  if (isNaN(signedTime) || signedTime > Date.now() + 24 * 60 * 60 * 1000) {
    return false;
  }

  const payloadsToTry: string[] = [];

  if (signOff.canonicalPayload) {
    // Ensure the payload actually binds this dossier
    if (
      signOff.canonicalPayload.includes(dossierId) &&
      signOff.canonicalPayload.includes(merkleRoot)
    ) {
      payloadsToTry.push(signOff.canonicalPayload);
    }
  }

  payloadsToTry.push(
    getSupervisorCanonicalPayload(
      dossierId,
      merkleRoot,
      signOff.supervisorId,
      signOff.signedAtIso
    )
  );
  payloadsToTry.push(`${dossierId}:${merkleRoot}`);
  payloadsToTry.push(`${dossierId}||${merkleRoot}`);

  for (const payload of payloadsToTry) {
    const valid = await verifyEcdsaSignature(
      signOff.publicKeyJwk,
      signOff.signatureHex,
      payload
    );
    if (valid) return true;
  }

  return false;
}
