// VANTAGE 2.0 save system.
//
// Layout (all localStorage, plain JSON):
//   vantage-race-club.save.v2.auto   working profile, written automatically (atomic: .tmp -> .bak -> primary)
//   vantage-race-club.save.v2.slot1  manual slot 1 (snapshot copy)
//   vantage-race-club.save.v2.slot2  manual slot 2
//   vantage-race-club.save.v2.slot3  manual slot 3
//   vantage-race-club.save.v1        legacy (1.0) profile, read once at boot and transferred or archived
//
// Every v2 record is an envelope:
//   { format: 'vantage-save', version: 2, slot, savedAt, checksum, data }
// The checksum is FNV-1a over JSON.stringify(data). Loading tries the primary key, then the
// .bak copy. Saves stamped with a version newer than this build are refused, never overwritten.
// Schema changes go through MIGRATIONS, one pure step per version.

import { CONFIG } from '../data/config.js';
import { VEHICLES, VEHICLE_BY_ID } from '../data/vehicles.js';
import { deepClone } from './utils.js';

export const SAVE_VERSION = 2;
export const SAVE_FORMAT = 'vantage-save';
export const STORAGE_PREFIX = 'vantage-race-club.save.v2.';
export const LEGACY_KEY = CONFIG.saveKey; // 'vantage-race-club.save.v1'
export const LEGACY_ARCHIVE_KEY = LEGACY_KEY + '.migrated';

export const SAVE_SLOTS = [
  { id: 'auto', key: `${STORAGE_PREFIX}auto`, label: 'AUTO SAVE', manual: false },
  { id: 'slot1', key: `${STORAGE_PREFIX}slot1`, label: 'SLOT 1', manual: true },
  { id: 'slot2', key: `${STORAGE_PREFIX}slot2`, label: 'SLOT 2', manual: true },
  { id: 'slot3', key: `${STORAGE_PREFIX}slot3`, label: 'SLOT 3', manual: true }
];
const SLOT_BY_ID = Object.fromEntries(SAVE_SLOTS.map((s) => [s.id, s]));

export class SaveError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'SaveError';
    this.code = code;
    if (cause) this.cause = cause;
  }
}

const TICK = (ms = 200) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

function makeReporter(onStep, total) {
  return (index, status, detail = '') => {
    try { onStep?.({ index, status, detail, total }); } catch (err) { console.warn('[VANTAGE] Save gate progress callback failed.', err); }
  };
}

/** FNV-1a checksum of the serialised profile. Detects truncated or hand-edited records. */
export function checksumOf(data) {
  const s = JSON.stringify(data);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function mergeDeep(base, extra) {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
  if (base && typeof base === 'object') {
    const out = { ...base };
    if (extra && typeof extra === 'object') {
      for (const key of Object.keys(extra)) {
        out[key] = key in base ? mergeDeep(base[key], extra[key]) : extra[key];
      }
    }
    return out;
  }
  return extra !== undefined ? extra : base;
}

function emptyUpgrades() {
  return Object.fromEntries(Object.keys(CONFIG.upgrades).map((k) => [k, 0]));
}

function defaultVehicleEntry(v) {
  return { owned: !v.unlock?.credits, paint: 'default', upgrades: emptyUpgrades(), xp: 0 };
}

export function createDefaultSave() {
  const vehicles = {};
  for (const v of VEHICLES) vehicles[v.id] = defaultVehicleEntry(v);
  const now = new Date().toISOString();
  return {
    version: SAVE_VERSION,
    createdAt: now,
    updatedAt: now,
    credits: CONFIG.startingCredits,
    selectedVehicle: 'falcon_s',
    vehicles,
    records: {},        // time-attack + mission personal bests, including ghost
    leaderboards: {},   // local top runs per track and class
    missions: {},       // { [missionId]: { attempts, completions, best, medal, rewardRank, scores, ... } }
    unlocks: {},        // flags and cosmetic unlocks
    stats: {
      missionsAttempted: 0, missionsCompleted: 0, gold: 0, silver: 0, bronze: 0,
      perfectRuns: 0, personalRecords: 0, totalVxp: 0, totalCredits: 0, distanceKm: 0, races: 0
    },
    settings: deepClone(CONFIG.defaultSettings),
    academySeen: false,
    // Story flags: introDone is false on a fresh save, so the first Play opens the cutscene once.
    story: { introDone: false }
  };
}

/**
 * Fill missing fields from the current defaults and repair content references.
 * Used for every loaded or migrated profile so game code only ever sees the current shape.
 */
export function normalizeSave(raw) {
  const defaults = createDefaultSave();
  const parsed = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const merged = mergeDeep(defaults, parsed);
  merged.version = SAVE_VERSION;

  merged.vehicles = merged.vehicles && typeof merged.vehicles === 'object' && !Array.isArray(merged.vehicles) ? merged.vehicles : {};
  for (const v of VEHICLES) {
    const entry = merged.vehicles[v.id];
    if (!entry || typeof entry !== 'object') merged.vehicles[v.id] = defaultVehicleEntry(v);
    else {
      const filled = mergeDeep(defaultVehicleEntry(v), entry);
      filled.upgrades = { ...emptyUpgrades(), ...(entry.upgrades && typeof entry.upgrades === 'object' ? entry.upgrades : {}) };
      merged.vehicles[v.id] = filled;
    }
  }
  if (!VEHICLE_BY_ID[merged.selectedVehicle]) merged.selectedVehicle = 'falcon_s';

  const credits = Number(merged.credits);
  merged.credits = Number.isFinite(credits) && credits >= 0 ? credits : CONFIG.startingCredits;

  for (const key of Object.keys(defaults.stats)) {
    const n = Number(merged.stats?.[key]);
    merged.stats[key] = Number.isFinite(n) && n >= 0 ? n : 0;
  }
  // Saves written before the story cutscene existed: players who already raced skip it.
  if (!parsed.story || typeof parsed.story !== 'object') {
    const raced = merged.stats.races + merged.stats.missionsAttempted > 0;
    merged.story = { introDone: raced };
  } else {
    merged.story = { introDone: !!parsed.story.introDone };
  }
  merged.academySeen = !!merged.academySeen;
  merged.records = merged.records && typeof merged.records === 'object' ? merged.records : {};
  merged.leaderboards = merged.leaderboards && typeof merged.leaderboards === 'object' ? merged.leaderboards : {};
  merged.missions = merged.missions && typeof merged.missions === 'object' ? merged.missions : {};
  merged.unlocks = merged.unlocks && typeof merged.unlocks === 'object' ? merged.unlocks : {};
  if (!merged.createdAt) merged.createdAt = new Date().toISOString();
  if (!merged.updatedAt) merged.updatedAt = merged.createdAt;
  return merged;
}

/**
 * Validate a profile before it is accepted. Returns a list of problems (empty = valid).
 * Throws SaveError('NEWER_VERSION') for a profile from a later build.
 */
export function validateSave(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['The save does not contain a profile.'];
  const v = Number(data.version ?? 1);
  if (!Number.isFinite(v) || v < 1) return ['The save has an invalid version number.'];
  if (v > SAVE_VERSION) throw new SaveError('NEWER_VERSION', `The save was made by a newer version (v${v}; this build reads up to v${SAVE_VERSION}).`);
  const issues = [];
  if (data.credits !== undefined && (!Number.isFinite(Number(data.credits)) || Number(data.credits) < 0)) issues.push('Credits value is invalid.');
  if (data.vehicles !== undefined && (typeof data.vehicles !== 'object' || data.vehicles === null || Array.isArray(data.vehicles))) issues.push('Garage data is invalid.');
  if (data.selectedVehicle !== undefined && typeof data.selectedVehicle !== 'string') issues.push('Selected vehicle is invalid.');
  if (data.stats !== undefined && (typeof data.stats !== 'object' || data.stats === null || Array.isArray(data.stats))) issues.push('Career statistics are invalid.');
  if (data.settings !== undefined && (typeof data.settings !== 'object' || data.settings === null || Array.isArray(data.settings))) issues.push('Settings data is invalid.');
  return issues;
}

// ---------------------------------------------------------------------------------------
// Migration chain: one pure step per schema version. Keep every step forever.
// ---------------------------------------------------------------------------------------
export const MIGRATIONS = {
  // v1 (VANTAGE 1.0) -> v2 (VANTAGE 2.0): stamped update time and migration record; the story
  // rule for saves that predate the cutscene is applied here. Field repair runs in normalizeSave.
  1: (data) => {
    const d = deepClone(data);
    if (!d.story || typeof d.story !== 'object') {
      const races = Number(d.stats?.races) || 0;
      const attempts = Number(d.stats?.missionsAttempted) || 0;
      d.story = { introDone: races + attempts > 0 };
    }
    const now = new Date().toISOString();
    d.version = 2;
    d.updatedAt = now;
    d.migrated = { from: 1, to: 2, at: now, app: 'VANTAGE 2.0' };
    return d;
  }
};

/** Run a raw profile through the migration chain up to SAVE_VERSION. */
export function migrateSave(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new SaveError('LEGACY_DAMAGED', 'The old save does not contain a profile.');
  }
  let v = Number(raw.version ?? 1);
  if (!Number.isFinite(v) || v < 1) throw new SaveError('LEGACY_DAMAGED', 'The old save has an invalid version number.');
  if (v > SAVE_VERSION) {
    throw new SaveError('NEWER_VERSION', `The save was made by a newer version (v${v}; this build reads up to v${SAVE_VERSION}).`);
  }
  let d = deepClone(raw);
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) throw new SaveError('UPGRADE_FAILED', `No upgrade step exists from version ${v}.`);
    d = step(d);
    v += 1;
    d.version = v;
  }
  return d;
}

/** Short, display-ready summary of a profile (used by the save gate and slot cards). */
export function summarizeSave(data) {
  const d = data || {};
  const owned = VEHICLES.filter((v) => d.vehicles?.[v.id]?.owned).length;
  const xp = Number(d.stats?.totalVxp) || 0;
  let licenceLevel = 1;
  for (const l of CONFIG.xpLevels) if (xp >= l.xp) licenceLevel = l.level;
  const levelInfo = CONFIG.xpLevels.find((l) => l.level === licenceLevel) || CONFIG.xpLevels[0];
  return {
    credits: Math.round(Number(d.credits) || 0),
    car: VEHICLE_BY_ID[d.selectedVehicle]?.name || 'Unknown vehicle',
    owned,
    totalCars: VEHICLES.length,
    races: Math.round(Number(d.stats?.races) || 0) + Math.round(Number(d.stats?.missionsAttempted) || 0),
    missions: Math.round(Number(d.stats?.missionsCompleted) || 0),
    licenceLevel,
    licenceName: levelInfo?.name || 'New Arrival',
    storyDone: !!d.story?.introDone,
    migratedFrom: d.migrated?.from ?? null,
    createdAt: d.createdAt || null,
    updatedAt: d.updatedAt || null
  };
}

function quotaLike(err) {
  return !!err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014 || err.number === -2147024882);
}

export class SaveManager {
  constructor() {
    this._timer = null;
    this.disabled = false;       // offline mode: nothing is saved this session
    this.blocked = null;         // 'NEWER_VERSION' when the auto slot belongs to a later build
    this.loadNotice = null;      // { code, text } shown once after boot
    this.lastSaveError = null;
    this._legacy = null;         // pending v1 record: { raw, bytes }
    this.legacyResolved = false;
    this._autoLoaded = false;
    this._probeLegacy();
    this.data = this._loadAuto();
    // Both a v2 auto save and a leftover v1 key: the v2 save wins; quietly archive the leftover.
    if (this._legacy && this._autoLoaded) {
      try { this._archiveLegacy(); this._legacy = null; } catch { /* keep the leftover; it no longer gates boot */ }
    }
  }

  // ---------------------------------------------------------------------------------------
  // Storage primitives
  // ---------------------------------------------------------------------------------------
  _ls() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) throw new Error('localStorage is not available');
      return localStorage;
    } catch (err) {
      throw new SaveError('STORAGE_BLOCKED', 'This browser blocked local storage for the game.', err);
    }
  }

  _lsGet(key) {
    const ls = this._ls();
    try { return ls.getItem(key); }
    catch (err) { throw new SaveError('STORAGE_BLOCKED', 'This browser blocked local storage for the game.', err); }
  }

  _lsSet(key, value) {
    const ls = this._ls();
    try { ls.setItem(key, value); }
    catch (err) {
      if (quotaLike(err)) throw new SaveError('NO_SPACE', 'The browser ran out of storage space.', err);
      throw new SaveError('WRITE_FAILED', 'The browser could not write the save.', err);
    }
  }

  _lsRemove(key) {
    const ls = this._ls();
    try { ls.removeItem(key); }
    catch (err) { throw new SaveError('STORAGE_BLOCKED', 'This browser blocked local storage for the game.', err); }
  }

  _probeLegacy() {
    try {
      const raw = this._lsGet(LEGACY_KEY);
      if (raw != null) this._legacy = { raw, bytes: raw.length };
    } catch (err) {
      this.blocked = 'STORAGE_BLOCKED';
      this.loadNotice = { code: 'STORAGE_BLOCKED', text: 'This browser blocked local storage. Progress cannot be saved in this session.' };
    }
  }

  /** True when a 1.0 save is waiting for the player's transfer / new-save choice. */
  hasLegacyPending() {
    return !!this._legacy && !this.legacyResolved && !this._autoLoaded;
  }

  // ---------------------------------------------------------------------------------------
  // Envelope read / atomic write
  // ---------------------------------------------------------------------------------------
  _decodeEnvelope(raw) {
    if (raw == null) return null;
    let env;
    try { env = JSON.parse(raw); }
    catch (err) { throw new SaveError('CORRUPT_JSON', 'The save file is not valid JSON.', err); }
    if (!env || typeof env !== 'object' || env.format !== SAVE_FORMAT || !env.data || typeof env.data !== 'object') {
      throw new SaveError('CORRUPT_FORMAT', 'The save file has an unexpected format.');
    }
    const envVersion = Number(env.version ?? env.data.version ?? 1);
    if (envVersion > SAVE_VERSION) {
      throw new SaveError('NEWER_VERSION', `The save was made by a newer version (v${envVersion}; this build reads up to v${SAVE_VERSION}).`);
    }
    if (env.checksum && env.checksum !== checksumOf(env.data)) {
      throw new SaveError('CHECKSUM', 'The save failed its integrity check.');
    }
    return env;
  }

  /** Read a slot: primary first, then its .bak. Returns { env, source } or null when empty. */
  _readSlot(slotId) {
    const slot = SLOT_BY_ID[slotId];
    if (!slot) throw new SaveError('NO_SLOT', 'That save slot does not exist.');
    let firstErr = null;
    for (const key of [slot.key, slot.key + '.bak']) {
      let raw;
      try { raw = this._lsGet(key); }
      catch (err) { if (!firstErr) firstErr = err; continue; }
      if (raw == null) continue;
      try {
        return { env: this._decodeEnvelope(raw), source: key === slot.key ? 'primary' : 'backup' };
      } catch (err) {
        if (err.code === 'NEWER_VERSION') throw err; // never fall back past a newer save
        if (!firstErr) firstErr = err;
      }
    }
    if (firstErr) throw firstErr;
    return null;
  }

  /**
   * Crash-safe write: temp key -> read back -> keep previous primary as .bak -> primary -> verify.
   * Throws SaveError on quota / blocked storage / verification failure.
   */
  _writeSlot(slotId, data) {
    const slot = SLOT_BY_ID[slotId];
    if (!slot) throw new SaveError('NO_SLOT', 'That save slot does not exist.');
    const env = {
      format: SAVE_FORMAT,
      app: 'vantage-race-club',
      version: SAVE_VERSION,
      slot: slot.id,
      savedAt: new Date().toISOString(),
      checksum: checksumOf(data),
      data
    };
    let json;
    try { json = JSON.stringify(env); }
    catch (err) { throw new SaveError('WRITE_FAILED', 'The save could not be converted to text.', err); }
    const ls = this._ls();
    const key = slot.key;
    try {
      ls.setItem(key + '.tmp', json);
      if (ls.getItem(key + '.tmp') !== json) throw new SaveError('VERIFY_FAILED', 'The temporary save did not read back correctly.');
      const previous = ls.getItem(key);
      if (previous != null) ls.setItem(key + '.bak', previous);
      ls.setItem(key, json);
      if (ls.getItem(key) !== json) throw new SaveError('VERIFY_FAILED', 'The new save did not read back correctly.');
      ls.removeItem(key + '.tmp');
    } catch (err) {
      if (err instanceof SaveError) throw err;
      if (quotaLike(err)) throw new SaveError('NO_SPACE', 'The browser ran out of storage space while writing the save.', err);
      throw new SaveError('WRITE_FAILED', 'The browser could not write the save.', err);
    }
    return env;
  }

  _restoreRaw(key, raw) {
    try {
      const ls = this._ls();
      if (raw == null) ls.removeItem(key);
      else ls.setItem(key, raw);
      ls.removeItem(key + '.tmp');
    } catch { /* best effort rollback */ }
  }

  _archiveLegacy() {
    const raw = this._lsGet(LEGACY_KEY);
    if (raw == null) return;
    try { this._lsSet(LEGACY_ARCHIVE_KEY, raw); } catch { /* no room for the archive copy: the verified new save is enough */ }
    this._lsRemove(LEGACY_KEY);
    if (this._lsGet(LEGACY_KEY) != null) {
      throw new SaveError('ARCHIVE_FAILED', 'The old save could not be moved out of the way. Close other tabs of the game and try again.');
    }
  }

  // ---------------------------------------------------------------------------------------
  // Boot load (auto slot)
  // ---------------------------------------------------------------------------------------
  _loadAuto() {
    let res = null;
    try {
      res = this._readSlot('auto');
    } catch (err) {
      if (err.code === 'NEWER_VERSION' || err.code === 'STORAGE_BLOCKED') {
        if (err.code === 'NEWER_VERSION') this.blocked = 'NEWER_VERSION';
        this.loadNotice = { code: err.code, text: `${err.message} Autosave is off to protect it.` };
        return createDefaultSave();
      }
      // Both the primary and the backup are unreadable: keep the damaged record aside and start fresh.
      try {
        const ls = this._ls();
        const key = SLOT_BY_ID.auto.key;
        const raw = ls.getItem(key);
        if (raw != null) ls.setItem(key + '.corrupt', raw);
        ls.removeItem(key);
        ls.removeItem(key + '.tmp');
      } catch { /* ignore */ }
      this.loadNotice = { code: err.code || 'CORRUPT', text: `The auto save could not be read (${err.message}) and was set aside. A fresh profile was started.` };
      return createDefaultSave();
    }
    if (!res) return createDefaultSave();
    try {
      const raw = res.env.data;
      const v = Number(raw.version ?? res.env.version ?? 1);
      if (v > SAVE_VERSION) throw new SaveError('NEWER_VERSION', `The save was made by a newer version (v${v}).`);
      const upgraded = v < SAVE_VERSION ? migrateSave(raw) : raw;
      const issues = validateSave(upgraded);
      if (issues.length) throw new SaveError('INVALID', issues[0]);
      const data = normalizeSave(upgraded);
      this._autoLoaded = true;
      if (res.source === 'backup') this.loadNotice = { code: 'BACKUP_USED', text: 'The main save file was unreadable. Its backup copy was loaded.' };
      if (v < SAVE_VERSION) {
        // Persist the upgraded profile so the next boot loads v2 directly.
        try { this._writeSlot('auto', data); } catch (err) { console.warn('[VANTAGE] Upgraded auto save could not be written yet.', err); }
      }
      return data;
    } catch (err) {
      if (err.code === 'NEWER_VERSION') {
        this.blocked = 'NEWER_VERSION';
        this.loadNotice = { code: 'NEWER_VERSION', text: `${err.message} Autosave is off to protect it.` };
        return createDefaultSave();
      }
      this.loadNotice = { code: err.code || 'CORRUPT', text: `The auto save could not be loaded (${err.message}). A fresh profile was started.` };
      return createDefaultSave();
    }
  }

  // ---------------------------------------------------------------------------------------
  // Normal saving (auto slot)
  // ---------------------------------------------------------------------------------------
  save(immediate = false) {
    // While an old 1.0 save is waiting for the player's choice, nothing may touch the auto slot:
    // an autosave here would create a default v2 profile and hide the transfer choice next boot.
    if (this.disabled || this.blocked || this.hasLegacyPending()) return;
    if (immediate) {
      if (this._timer) clearTimeout(this._timer);
      this._timer = null;
      this._write();
      return;
    }
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this._write(); }, 180);
  }

  _write() {
    if (this.disabled || this.blocked || this.hasLegacyPending()) return false;
    try {
      this.data.updatedAt = new Date().toISOString();
      this._writeSlot('auto', this.data);
      this._autoLoaded = true;
      this.lastSaveError = null;
      return true;
    } catch (err) {
      this.lastSaveError = err;
      console.warn('[VANTAGE] Could not write save data.', err);
      return false;
    }
  }

  flush() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    return this._write();
  }

  /** Wipe every profile key and start a fresh auto save (used by tests and profile reset). */
  reset() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        for (const s of SAVE_SLOTS) for (const suffix of ['', '.bak', '.tmp']) localStorage.removeItem(s.key + suffix);
        localStorage.removeItem(SLOT_BY_ID.auto.key + '.corrupt');
        localStorage.removeItem(LEGACY_KEY);
        localStorage.removeItem(LEGACY_ARCHIVE_KEY);
      }
    } catch { /* ignore */ }
    this._legacy = null;
    this.legacyResolved = false;
    this.disabled = false;
    this.blocked = null;
    this.loadNotice = null;
    this._autoLoaded = false;
    this.data = createDefaultSave();
    this._write();
  }

  /** Keep playing without saving when storage is unavailable. */
  enterOfflineMode() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    this.disabled = true;
    this._legacy = null;
    this.legacyResolved = true;
    this.data = createDefaultSave();
    this.loadNotice = { code: 'OFFLINE', text: 'Saving is off in this session. Progress will be lost when the page closes.' };
  }

  // ---------------------------------------------------------------------------------------
  // Legacy (v1) save gate
  // ---------------------------------------------------------------------------------------
  /** Read-only peek at the old save for the choice screen. Never throws. */
  inspectLegacy() {
    const leg = this._legacy;
    const out = { bytes: leg?.bytes ?? 0, version: null, createdAt: null, credits: null, cars: null, races: null, missions: null, valid: false, problem: null };
    if (!leg) { out.problem = 'No old save was found.'; return out; }
    try {
      const raw = JSON.parse(leg.raw);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { out.problem = 'The old save does not contain a profile.'; return out; }
      const v = Number(raw.version ?? 1);
      out.version = Number.isFinite(v) ? v : null;
      if (!Number.isFinite(v) || v < 1) { out.problem = 'The old save has an invalid version number.'; return out; }
      if (v > SAVE_VERSION) { out.problem = `It was made by a newer version (v${v}).`; return out; }
      const probe = normalizeSave(v < SAVE_VERSION ? migrateSave(raw) : raw);
      const s = summarizeSave(probe);
      out.credits = s.credits;
      out.createdAt = s.createdAt;
      out.cars = s.owned;
      out.races = s.races;
      out.missions = s.missions;
      out.car = s.car;
      out.valid = true;
    } catch (err) {
      out.problem = err?.message || 'The old save could not be read.';
    }
    return out;
  }

  /**
   * Transfer the v1 save into the v2 auto slot. Steps are reported through onStep:
   *   ({ index, status: 'active' | 'done' | 'error' | 'complete', detail, total })
   * Returns { ok: true, summary } or { ok: false, code, reason }. On any failure the auto
   * slot and the old save are left as they were.
   */
  async transferLegacy(onStep) {
    const steps = [
      { id: 'read', label: 'Reading the old save' },
      { id: 'check', label: 'Checking the save version' },
      { id: 'upgrade', label: 'Upgrading the save to v2' },
      { id: 'write', label: 'Writing the new auto save' },
      { id: 'verify', label: 'Verifying the new save' },
      { id: 'archive', label: 'Archiving the old save' }
    ];
    const report = makeReporter(onStep, steps.length);
    const autoKey = SLOT_BY_ID.auto.key;
    let prevRaw = null;
    let wrote = false;
    let mTime = 0;
    try {
      // 1. Read
      report(0, 'active'); mTime = performance.now(); await TICK(200);
      const raw = this._lsGet(LEGACY_KEY);
      if (raw == null) throw new SaveError('LEGACY_MISSING', 'The old save could not be found. It may have been removed in another tab.');
      report(0, 'done', `${raw.length.toLocaleString('en-US')} bytes`);

      // 2. Check version and shape
      report(1, 'active'); await TICK(180);
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch (err) { throw new SaveError('LEGACY_DAMAGED', `The old save is damaged and cannot be read (${err.message}).`, err); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new SaveError('LEGACY_DAMAGED', 'The old save does not contain a profile.');
      const v = Number(parsed.version ?? 1);
      if (!Number.isFinite(v) || v < 1) throw new SaveError('LEGACY_DAMAGED', 'The old save has an invalid version number.');
      if (v > SAVE_VERSION) throw new SaveError('NEWER_VERSION', `The old save is from a newer version (v${v}); this build reads up to v${SAVE_VERSION}.`);
      report(1, 'done', `version ${v}`);

      // 3. Upgrade
      report(2, 'active'); await TICK(240);
      const upgraded = v < SAVE_VERSION ? migrateSave(parsed) : deepClone(parsed);
      const issues = validateSave(upgraded);
      if (issues.length) throw new SaveError('UPGRADE_FAILED', `The upgraded save did not pass its checks: ${issues[0]}`);
      const data = normalizeSave(upgraded);
      data.migrated = { from: v, to: SAVE_VERSION, at: new Date().toISOString(), app: 'VANTAGE 2.0' };
      data.updatedAt = data.migrated.at;
      report(2, 'done', `version ${v} → ${SAVE_VERSION}`);

      // 4. Write
      report(3, 'active'); await TICK(240);
      prevRaw = this._lsGet(autoKey);
      this._writeSlot('auto', data);
      wrote = true;
      report(3, 'done', 'written');

      // 5. Verify
      report(4, 'active'); await TICK(260);
      const check = this._readSlot('auto');
      if (!check || check.env.checksum !== checksumOf(data) || Number(check.env.data?.version) !== SAVE_VERSION) {
        throw new SaveError('VERIFY_FAILED', 'The new save did not match what was written. Your old save was kept.');
      }
      report(4, 'done', 'checksum OK');

      // 6. Archive the old save
      report(5, 'active'); await TICK(200);
      this._archiveLegacy();
      report(5, 'done', 'old save archived');

      this.data = normalizeSave(check.env.data);
      this._autoLoaded = true;
      this.legacyResolved = true;
      this._legacy = null;
      this.blocked = null;
      report(-1, 'complete');
      return { ok: true, summary: summarizeSave(this.data), elapsedMs: Math.round(performance.now() - mTime) };
    } catch (err) {
      if (wrote) this._restoreRaw(autoKey, prevRaw);
      const e = err instanceof SaveError ? err : new SaveError('UPGRADE_FAILED', err?.message || 'The save could not be transferred.', err);
      report(-1, 'error', e.message);
      return { ok: false, code: e.code, reason: e.message };
    }
  }

  /**
   * Keep the old save as an archive and create a fresh v2 profile in the auto slot.
   * Same step report contract as transferLegacy(). On failure the old save is put back.
   */
  async startFresh(onStep) {
    const steps = [
      { id: 'archive', label: 'Archiving the old save' },
      { id: 'create', label: 'Creating a new save' },
      { id: 'write', label: 'Writing the new auto save' },
      { id: 'verify', label: 'Verifying the new save' }
    ];
    const report = makeReporter(onStep, steps.length);
    const autoKey = SLOT_BY_ID.auto.key;
    const legacyRaw = this._lsGet(LEGACY_KEY);
    const hadLegacy = legacyRaw != null;
    let prevRaw = null;
    let wrote = false;
    let archived = false;
    try {
      // 1. Archive the old save (kept, just moved aside so the game stops asking)
      report(0, 'active'); await TICK(200);
      prevRaw = this._lsGet(autoKey);
      if (hadLegacy) {
        try { this._lsSet(LEGACY_ARCHIVE_KEY, legacyRaw); } catch { /* no room for the archive copy: old save still held in memory for rollback */ }
        this._lsRemove(LEGACY_KEY);
        archived = true;
        if (this._lsGet(LEGACY_KEY) != null) throw new SaveError('ARCHIVE_FAILED', 'The old save could not be moved out of the way. Close other tabs of the game and try again.');
        report(0, 'done', 'old save archived');
      } else {
        report(0, 'done', 'no old save to archive');
      }

      // 2. Create
      report(1, 'active'); await TICK(180);
      const fresh = createDefaultSave();
      fresh.freshStart = { at: fresh.createdAt, archivedLegacy: archived };
      report(1, 'done', 'fresh profile');

      // 3. Write
      report(2, 'active'); await TICK(220);
      this._writeSlot('auto', fresh);
      wrote = true;
      report(2, 'done', 'written');

      // 4. Verify
      report(3, 'active'); await TICK(240);
      const check = this._readSlot('auto');
      if (!check || check.env.checksum !== checksumOf(fresh)) {
        throw new SaveError('VERIFY_FAILED', 'The new save did not match what was written.');
      }
      report(3, 'done', 'checksum OK');

      this.data = normalizeSave(check.env.data);
      this._autoLoaded = true;
      this.legacyResolved = true;
      this._legacy = null;
      this.blocked = null;
      report(-1, 'complete');
      return { ok: true, summary: summarizeSave(this.data), archivedOldSave: archived };
    } catch (err) {
      if (wrote) this._restoreRaw(autoKey, prevRaw);
      if (archived && hadLegacy) {
        try {
          this._lsSet(LEGACY_KEY, legacyRaw);
          try { localStorage.removeItem(LEGACY_ARCHIVE_KEY); } catch { /* ignore */ }
        } catch { /* rollback is best effort */ }
      }
      const e = err instanceof SaveError ? err : new SaveError('WRITE_FAILED', err?.message || 'The new save could not be created.', err);
      report(-1, 'error', e.message);
      return { ok: false, code: e.code, reason: e.message };
    }
  }

  // ---------------------------------------------------------------------------------------
  // Manual save slots (Settings -> Save Slots)
  // ---------------------------------------------------------------------------------------
  /** Info for every slot: auto first, then the three manual slots. */
  listSlots() {
    return SAVE_SLOTS.map((s) => this.slotInfo(s.id));
  }

  slotInfo(id) {
    const slot = SLOT_BY_ID[id];
    if (!slot) return null;
    const out = {
      id: slot.id, label: slot.label, manual: slot.manual, active: id === 'auto',
      exists: false, ok: false, savedAt: null, error: null, summary: null, bytes: 0
    };
    if (id === 'auto') {
      out.exists = !!this._autoLoaded && !this.disabled;
      out.ok = true;
      out.savedAt = this.data.updatedAt || this.data.createdAt || null;
      out.summary = summarizeSave(this.data);
      out.error = this.blocked === 'NEWER_VERSION' ? 'The auto save is from a newer version and is not being overwritten.' : (this.disabled ? 'Saving is off in this session.' : null);
      return out;
    }
    try {
      const res = this._readSlot(id);
      if (!res) return out;
      out.exists = true;
      out.savedAt = res.env.savedAt || res.env.data?.updatedAt || null;
      try { out.bytes = (this._lsGet(slot.key) || '').length; } catch { out.bytes = 0; }
      let data = res.env.data;
      const v = Number(data.version ?? res.env.version ?? 1);
      if (v > SAVE_VERSION) throw new SaveError('NEWER_VERSION', 'This slot was made by a newer version of the game.');
      const upgraded = v < SAVE_VERSION ? migrateSave(data) : data;
      const issues = validateSave(upgraded);
      if (issues.length) throw new SaveError('INVALID', issues[0]);
      out.summary = summarizeSave(normalizeSave(upgraded));
      out.ok = true;
      if (res.source === 'backup') out.recoveredFromBackup = true;
    } catch (err) {
      out.exists = true;
      out.error = err?.message || 'This slot cannot be read.';
    }
    return out;
  }

  /** Copy the live profile into a manual slot. */
  saveToSlot(id) {
    const slot = SLOT_BY_ID[id];
    if (!slot || id === 'auto') return { ok: false, code: 'NO_SLOT', reason: 'The auto save is already kept up to date by the game.' };
    if (this.disabled) return { ok: false, code: 'OFFLINE', reason: 'Saving is off in this session.' };
    if (this.blocked) return { ok: false, code: this.blocked, reason: 'Autosave is paused to protect a save from a newer version. Reload the page to use this profile.' };
    try {
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      const copy = normalizeSave(this.data);
      copy.updatedAt = new Date().toISOString();
      const env = this._writeSlot(id, copy);
      return { ok: true, savedAt: env.savedAt, summary: summarizeSave(copy) };
    } catch (err) {
      return { ok: false, code: err.code || 'WRITE_FAILED', reason: err?.message || 'The slot could not be written.' };
    }
  }

  /** Make a manual slot the live profile (it becomes the auto save). */
  loadSlot(id) {
    const slot = SLOT_BY_ID[id];
    if (!slot || id === 'auto') return { ok: false, code: 'NO_SLOT', reason: id === 'auto' ? 'The auto save is already the live profile.' : 'That save slot does not exist.' };
    if (this.disabled) return { ok: false, code: 'OFFLINE', reason: 'Saving is off in this session.' };
    try {
      const res = this._readSlot(id);
      if (!res) return { ok: false, code: 'EMPTY', reason: `${slot.label} is empty.` };
      let data = res.env.data;
      const v = Number(data.version ?? res.env.version ?? 1);
      if (v > SAVE_VERSION) throw new SaveError('NEWER_VERSION', 'This slot was made by a newer version of the game.');
      const upgraded = v < SAVE_VERSION ? migrateSave(data) : data;
      const issues = validateSave(upgraded);
      if (issues.length) throw new SaveError('INVALID', issues[0]);
      const loaded = normalizeSave(upgraded);
      loaded.updatedAt = new Date().toISOString();
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      // The previous auto save is kept as auto.bak by the atomic write.
      this._writeSlot('auto', loaded);
      this.data = loaded;
      this._autoLoaded = true;
      this.blocked = null;
      return { ok: true, data: this.data, fromBackup: res.source === 'backup' };
    } catch (err) {
      return { ok: false, code: err?.code || 'LOAD_FAILED', reason: err?.message || 'The slot could not be loaded.' };
    }
  }

  /** Erase a manual slot. */
  deleteSlot(id) {
    const slot = SLOT_BY_ID[id];
    if (!slot || id === 'auto') return { ok: false, reason: 'The auto save cannot be deleted.' };
    try {
      for (const suffix of ['', '.bak', '.tmp']) this._lsRemove(slot.key + suffix);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'The browser blocked local storage.' };
    }
  }
}
