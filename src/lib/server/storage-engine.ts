import fs from "node:fs";
import path from "node:path";
import {
  SMSHeartbeatAnchor,
  SupervisorSignOff,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import { verifySupervisorSignOff } from "@/lib/auth/session";

/**
 * Interface contract for ZeroEye Durable Server Storage Engine.
 * Specifications: PROJECT.md § 3 / ORIGINAL_REQUEST.md § R3.
 */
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
}

/**
 * Robust file-backed storage engine with atomic writes and crash-consistency.
 * Survives server process restarts, container reboots, and worker recycles.
 */
export class FileBackedDurableStorageEngine implements DurableStorageEngine {
  readonly filePath: string;
  private state: {
    dossiers: Record<string, ZeroEyeDossier>;
    smsAnchors: Record<string, SMSHeartbeatAnchor>;
    usedNullifiers: Record<string, string>; // `${epochId}:${nullifier}` -> dossierId
    seeded: boolean;
  };

  constructor(filePath?: string) {
    this.filePath =
      filePath ||
      process.env.ZEROEYE_STORAGE_FILE ||
      path.join(process.cwd(), "data", "situation_room_store.json");
    this.state = {
      dossiers: {},
      smsAnchors: {},
      usedNullifiers: {},
      seeded: false,
    };
    this._ensureDir();
    this._load();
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
          seeded: parsed.seeded ?? Object.keys(parsed.dossiers || {}).length > 0,
        };
      } catch (err) {
        console.error("Failed to load store file:", err);
      }
    }
  }

  private _save() {
    this._ensureDir();
    const tmp = `${this.filePath}.tmp.${Date.now()}_${Math.random().toString(36).slice(2)}`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf-8");
    fs.renameSync(tmp, this.filePath);
  }

  get isSeeded(): boolean {
    this._load();
    return this.state.seeded || Object.keys(this.state.dossiers).length > 0;
  }

  setSeeded(val: boolean) {
    this.state.seeded = val;
    this._save();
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
      return false; // Already exists in this epoch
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
    // Reject duplicate supervisor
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

    // Verify cryptographic signature if present
    if (signOff.publicKeyJwk && signOff.signatureHex) {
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

// Global singleton for server runtime (re-used across API routes in same node process)
const globalForStorage = globalThis as unknown as {
  __zeroEyeStorageEngine?: FileBackedDurableStorageEngine;
};

export function getDefaultStorageEngine(): FileBackedDurableStorageEngine {
  if (!globalForStorage.__zeroEyeStorageEngine) {
    globalForStorage.__zeroEyeStorageEngine = new FileBackedDurableStorageEngine();
  }
  return globalForStorage.__zeroEyeStorageEngine;
}
