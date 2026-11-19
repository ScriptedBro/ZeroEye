/**
 * Storage test utilities for ZeroEye E2E tests.
 * Validates the DurableStorageEngine interface defined in PROJECT.md § 3:
 * - Dossier persistence across process restart
 * - Dossier ID collision protection (status: "conflict" or 409 Conflict)
 * - Epoch-scoped Poseidon nullifier recording and deduplication
 * - SMS heartbeat anchor persistence
 * - Cryptographic dual-supervisor sign-off recording
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

/**
 * Creates a reference durable storage implementation matching the interface contract
 * in PROJECT.md § 3, used to verify mathematical persistence properties and test
 * any underlying storage engines.
 */
export class FileBackedDurableStorageEngine {
  constructor(filePath) {
    this.filePath = filePath || path.join(os.tmpdir(), `zeroeye_test_store_${Date.now()}_${Math.random().toString(36).slice(2)}.json`);
    this.state = {
      dossiers: {},
      smsAnchors: {},
      usedNullifiers: {}, // epochId:nullifier -> dossierId
    };
    this._load();
  }

  _load() {
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, "utf-8");
        this.state = JSON.parse(raw);
      } catch (err) {
        console.error("Failed to load store file:", err);
      }
    }
  }

  _save() {
    const tmp = `${this.filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf-8");
    fs.renameSync(tmp, this.filePath);
  }

  async getDossier(id) {
    this._load();
    return this.state.dossiers[id] || null;
  }

  async listDossiers() {
    this._load();
    return Object.values(this.state.dossiers);
  }

  async storeDossier(dossier) {
    this._load();
    if (this.state.dossiers[dossier.id]) {
      return { status: "conflict", message: `Dossier ${dossier.id} already exists.` };
    }
    this.state.dossiers[dossier.id] = dossier;
    this._save();
    return { status: "stored" };
  }

  async getSmsAnchor(prefix) {
    this._load();
    return this.state.smsAnchors[prefix.toLowerCase()] || null;
  }

  async storeSmsAnchor(anchor) {
    this._load();
    const prefix = anchor.merkleRootPrefix.toLowerCase();
    this.state.smsAnchors[prefix] = anchor;
    this._save();
  }

  async hasNullifier(nullifier, epochId) {
    this._load();
    const key = `${epochId}:${nullifier}`;
    return Boolean(this.state.usedNullifiers[key]);
  }

  async recordNullifier(nullifier, epochId, dossierId) {
    this._load();
    const key = `${epochId}:${nullifier}`;
    if (this.state.usedNullifiers[key]) {
      return false; // Already exists in this epoch
    }
    this.state.usedNullifiers[key] = dossierId;
    this._save();
    return true;
  }

  async addSupervisorSignOff(dossierId, signOff) {
    this._load();
    const dossier = this.state.dossiers[dossierId];
    if (!dossier) {
      throw new Error(`Dossier ${dossierId} not found`);
    }

    const signOffs = dossier.supervisorSignOffs || [];
    // Reject duplicate supervisor
    const alreadySigned = signOffs.some(
      (s) => s.supervisorId === signOff.supervisorId ||
             (s.publicKeyJwk && signOff.publicKeyJwk && s.publicKeyJwk.x === signOff.publicKeyJwk.x)
    );
    if (alreadySigned) {
      throw new Error(`Duplicate supervisor sign-off: ${signOff.supervisorId} has already signed.`);
    }

    const nextSignOffs = [...signOffs, signOff];
    const hitlStatus =
      nextSignOffs.length >= 2 ? "PUBLISHED_TO_OBSERVATORY" : "SUPERVISOR_1_SIGNED";

    const updated = {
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
