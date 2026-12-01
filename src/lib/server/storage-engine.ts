import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  SMSHeartbeatAnchor,
  SupervisorSignOff,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import {
  isValidPublicEcdsaP256Jwk,
  verifySupervisorSignOff,
} from "@/lib/auth/session";

export interface DurableStorageEngine {
  getDossier(id: string): Promise<ZeroEyeDossier | null>;
  listDossiers(): Promise<ZeroEyeDossier[]>;
  storeDossier(
    dossier: ZeroEyeDossier,
    options?: { allowOverwrite?: boolean }
  ): Promise<{ status: "stored" | "conflict"; message?: string }>;
  getSmsAnchor(prefix: string): Promise<SMSHeartbeatAnchor | null>;
  storeSmsAnchor(anchor: SMSHeartbeatAnchor): Promise<void>;
  hasNullifier(nullifier: string, epochId: string): Promise<boolean>;
  recordNullifier(
    nullifier: string,
    epochId: string,
    dossierId: string
  ): Promise<boolean>;
  addSupervisorSignOff(
    dossierId: string,
    signOff: SupervisorSignOff
  ): Promise<ZeroEyeDossier>;
  registerObserverPublicKey(userId: string, pubKeyJwk: JsonWebKey): void;
  isRegisteredObserverPublicKey(pubKeyJwk: JsonWebKey): boolean;
  registerSupervisorPublicKey(supervisorId: string, pubKeyJwk: JsonWebKey): void;
  getSupervisorPublicKey(supervisorId: string): JsonWebKey | null;
}

export class FileBackedDurableStorageEngine implements DurableStorageEngine {
  readonly filePath: string;
  private state: {
    dossiers: Record<string, ZeroEyeDossier>;
    smsAnchors: Record<string, SMSHeartbeatAnchor>;
    usedNullifiers: Record<string, string>; // `${epochId}:${nullifier}` -> dossierId
    registeredObserverKeys: Record<string, JsonWebKey>; // userId -> public ECDSA P-256 JWK (never private)
    registeredSupervisorKeys: Record<string, JsonWebKey>; // supervisorId -> public ECDSA P-256 JWK
    seeded: boolean;
  };

  constructor(filePath?: string) {
    this.filePath = this._resolveWritablePath(filePath);
    this.state = {
      dossiers: {},
      smsAnchors: {},
      usedNullifiers: {},
      registeredObserverKeys: {},
      registeredSupervisorKeys: {},
      seeded: false,
    };
    this._ensureDir();
    this._load();
  }

  private _resolveWritablePath(explicitPath?: string): string {
    if (explicitPath) return explicitPath;
    if (process.env.ZEROEYE_STORAGE_FILE) return process.env.ZEROEYE_STORAGE_FILE;

    // On Vercel / serverless platforms, process.cwd() (/var/task) is read-only.
    // Always use os.tmpdir() (/tmp) there, or fall back to /tmp if data/ isn't writable.
    const tmpFallback = path.join(os.tmpdir(), "zeroeye_situation_room_store.json");
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      return tmpFallback;
    }

    const defaultPath = path.join(
      process.cwd(),
      "data",
      "situation_room_store.json"
    );
    try {
      const dir = path.dirname(defaultPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      return defaultPath;
    } catch {
      return tmpFallback;
    }
  }

  private _ensureDir() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {}
    }
  }

  private _load() {
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, "utf-8");
        const parsed = JSON.parse(raw);
        this.state = {
          dossiers: parsed.dossiers || {},
          smsAnchors: parsed.smsAnchors || {},
          usedNullifiers: parsed.usedNullifiers || {},
          registeredObserverKeys: parsed.registeredObserverKeys || {},
          registeredSupervisorKeys: parsed.registeredSupervisorKeys || {},
          seeded:
            parsed.seeded ?? Object.keys(parsed.dossiers || {}).length > 0,
        };
      } catch (err) {
        console.error("Failed to load store file:", err);
      }
    }
  }

  private _save() {
    try {
      this._ensureDir();
      const tmp = `${this.filePath}.tmp.${Date.now()}_${Math.random()
        .toString(36)
        .slice(2)}`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf-8");
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      // Never crash requests with HTTP 500 on read-only filesystems; state stays intact in memory.
      console.warn("Storage persistence fallback (in-memory only):", err);
    }
  }

  get isSeeded(): boolean {
    this._load();
    return Object.keys(this.state.dossiers).length > 0;
  }

  setSeeded(val: boolean) {
    this.state.seeded = val;
    this._save();
  }

  registerObserverPublicKey(userId: string, pubKeyJwk: JsonWebKey): void {
    if (!isValidPublicEcdsaP256Jwk(pubKeyJwk)) {
      throw new Error("Invalid public ECDSA P-256 JWK (private keys rejected).");
    }
    this._load();
    this.state.registeredObserverKeys[userId] = {
      kty: "EC",
      crv: "P-256",
      x: pubKeyJwk.x,
      y: pubKeyJwk.y,
      ext: true,
      key_ops: ["verify"],
    };
    this._save();
  }

  isRegisteredObserverPublicKey(pubKeyJwk: JsonWebKey): boolean {
    if (!isValidPublicEcdsaP256Jwk(pubKeyJwk)) return false;
    this._load();
    return Object.values(this.state.registeredObserverKeys).some(
      (k) => k.x === pubKeyJwk.x && k.y === pubKeyJwk.y
    );
  }

  registerSupervisorPublicKey(supervisorId: string, pubKeyJwk: JsonWebKey): void {
    if (!isValidPublicEcdsaP256Jwk(pubKeyJwk)) {
      throw new Error("Invalid supervisor public ECDSA P-256 JWK.");
    }
    this._load();
    this.state.registeredSupervisorKeys[supervisorId] = {
      kty: "EC",
      crv: "P-256",
      x: pubKeyJwk.x,
      y: pubKeyJwk.y,
      ext: true,
      key_ops: ["verify"],
    };
    this._save();
  }

  getSupervisorPublicKey(supervisorId: string): JsonWebKey | null {
    this._load();
    return this.state.registeredSupervisorKeys[supervisorId] || null;
  }

  async getDossier(id: string): Promise<ZeroEyeDossier | null> {
    this._load();
    return this.state.dossiers[id] || null;
  }

  getDossierSync(id: string): ZeroEyeDossier | null {
    this._load();
    return this.state.dossiers[id] || null;
  }

  async hasDossier(id: string): Promise<boolean> {
    this._load();
    return Boolean(this.state.dossiers[id]);
  }

  hasDossierSync(id: string): boolean {
    this._load();
    return Boolean(this.state.dossiers[id]);
  }

  async listDossiers(): Promise<ZeroEyeDossier[]> {
    this._load();
    return Object.values(this.state.dossiers);
  }

  async storeDossier(
    dossier: ZeroEyeDossier,
    options?: { allowOverwrite?: boolean }
  ): Promise<{ status: "stored" | "conflict"; message?: string }> {
    this._load();
    if (!options?.allowOverwrite && this.state.dossiers[dossier.id]) {
      return {
        status: "conflict",
        message: `Dossier ${dossier.id} already exists.`,
      };
    }
    this.state.dossiers[dossier.id] = dossier;
    this._save();
    return { status: "stored" };
  }

  async getSmsAnchor(prefix: string): Promise<SMSHeartbeatAnchor | null> {
    this._load();
    return this.state.smsAnchors[prefix.toLowerCase()] || null;
  }

  getSmsAnchorSync(prefix: string): SMSHeartbeatAnchor | null {
    this._load();
    return this.state.smsAnchors[prefix.toLowerCase()] || null;
  }

  async storeSmsAnchor(anchor: SMSHeartbeatAnchor): Promise<void> {
    this._load();
    const prefix = anchor.merkleRootPrefix.toLowerCase();
    this.state.smsAnchors[prefix] = anchor;
    this._save();
  }

  async listSmsAnchors(): Promise<SMSHeartbeatAnchor[]> {
    this._load();
    return Object.values(this.state.smsAnchors);
  }

  getSyncSmsAnchors(): SMSHeartbeatAnchor[] {
    this._load();
    return Object.values(this.state.smsAnchors);
  }

  async hasNullifier(nullifier: string, epochId: string): Promise<boolean> {
    this._load();
    const key = `${epochId}:${nullifier}`;
    return Boolean(this.state.usedNullifiers[key]);
  }

  getNullifierOwner(nullifier: string, epochId?: string): string | null {
    this._load();
    if (epochId) {
      const key = `${epochId}:${nullifier}`;
      return this.state.usedNullifiers[key] || null;
    }
    for (const [key, dossierId] of Object.entries(this.state.usedNullifiers)) {
      if (key.endsWith(`:${nullifier}`) || key === nullifier) {
        return dossierId;
      }
    }
    return null;
  }

  async recordNullifier(
    nullifier: string,
    epochId: string,
    dossierId: string
  ): Promise<boolean> {
    this._load();
    const key = `${epochId}:${nullifier}`;
    if (this.state.usedNullifiers[key]) {
      return false;
    }
    this.state.usedNullifiers[key] = dossierId;
    this._save();
    return true;
  }

  async addSupervisorSignOff(
    dossierId: string,
    signOff: SupervisorSignOff
  ): Promise<ZeroEyeDossier> {
    this._load();
    const dossier = this.state.dossiers[dossierId];
    if (!dossier) {
      throw new Error(`Dossier ${dossierId} not found`);
    }

    const signOffs = dossier.supervisorSignOffs || [];
    const isDuplicate = signOffs.some(
      (s) =>
        s.supervisorId === signOff.supervisorId ||
        (s.publicKeyJwk &&
          signOff.publicKeyJwk &&
          s.publicKeyJwk.x === signOff.publicKeyJwk.x)
    );
    if (isDuplicate) {
      const err = new Error(
        `Duplicate supervisor sign-off: Supervisor ${signOff.supervisorId} has already signed this dossier.`
      );
      (err as { status?: number }).status = 409;
      throw err;
    }

    // Require cryptographic ECDSA P-256 signature bound to registered supervisor public key
    if (!signOff.publicKeyJwk || !signOff.signatureHex) {
      const err = new Error(
        "Cryptographic ECDSA P-256 signature and public key are mandatory for supervisor sign-off."
      );
      (err as { status?: number }).status = 400;
      throw err;
    }

    const registeredPub = this.state.registeredSupervisorKeys[signOff.supervisorId];
    if (
      registeredPub &&
      (registeredPub.x !== signOff.publicKeyJwk.x ||
        registeredPub.y !== signOff.publicKeyJwk.y)
    ) {
      const err = new Error(
        "Supervisor public key does not match the registered accredited key for this session."
      );
      (err as { status?: number }).status = 403;
      throw err;
    }

    const isValid = await verifySupervisorSignOff(
      signOff,
      dossier.id,
      dossier.merkleSeal?.merkleRoot || ""
    );
    if (!isValid) {
      const err = new Error(
        "Supervisor signature failed cryptographic ECDSA verification."
      );
      (err as { status?: number }).status = 400;
      throw err;
    }

    const nextSignOffs = [...signOffs, signOff];
    const distinctSupervisors = new Set(nextSignOffs.map((s) => s.supervisorId));
    const distinctKeys = new Set(
      nextSignOffs.map((s) => s.publicKeyJwk?.x || s.supervisorId)
    );

    const hitlStatus =
      distinctSupervisors.size >= 2 && distinctKeys.size >= 2
        ? "PUBLISHED_TO_OBSERVATORY"
        : "SUPERVISOR_1_SIGNED";

    const updated: ZeroEyeDossier = {
      ...dossier,
      supervisorSignOffs: nextSignOffs,
      hitlStatus,
    };
    this.state.dossiers[dossierId] = updated;
    this._save();
    return updated;
  }

  cleanup() {
    if (fs.existsSync(this.filePath)) {
      try {
        fs.unlinkSync(this.filePath);
      } catch {}
    }
  }
}

const globalForStorage = globalThis as unknown as {
  __zeroEyeStorageEngine?: FileBackedDurableStorageEngine;
};

export function getDefaultStorageEngine(): FileBackedDurableStorageEngine {
  if (!globalForStorage.__zeroEyeStorageEngine) {
    globalForStorage.__zeroEyeStorageEngine =
      new FileBackedDurableStorageEngine();
  }
  return globalForStorage.__zeroEyeStorageEngine;
}
