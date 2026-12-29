import { CONFIG } from '../data/config.js';
import { VEHICLES, VEHICLE_BY_ID } from '../data/vehicles.js';
import { deepClone } from './utils.js';

const SAVE_VERSION = 1;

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

function createDefaultSave() {
  const vehicles = {};
  for (const v of VEHICLES) {
    vehicles[v.id] = {
      owned: !v.unlock?.credits,
      paint: 'default',
      upgrades: emptyUpgrades(),
      xp: 0
    };
  }
  return {
    version: SAVE_VERSION,
    createdAt: new Date().toISOString(),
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

export class SaveManager {
  constructor() {
    this.data = this.load();
    this._timer = null;
  }

  load() {
    const defaults = createDefaultSave();
    try {
      const raw = localStorage.getItem(CONFIG.saveKey);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      const merged = mergeDeep(defaults, parsed);
      // Repair missing vehicle entries after content updates.
      for (const v of VEHICLES) {
        if (!merged.vehicles[v.id]) merged.vehicles[v.id] = { owned: !v.unlock?.credits, paint: 'default', upgrades: emptyUpgrades(), xp: 0 };
        merged.vehicles[v.id].upgrades = { ...emptyUpgrades(), ...(merged.vehicles[v.id].upgrades || {}) };
      }
      if (!VEHICLE_BY_ID[merged.selectedVehicle]) merged.selectedVehicle = 'falcon_s';
      // Saves written before the story cutscene existed: players who already raced skip it.
      if (!parsed.story) {
        const raced = (Number(merged.stats?.races) || 0) + (Number(merged.stats?.missionsAttempted) || 0) > 0;
        merged.story = { introDone: raced };
      }
      return merged;
    } catch (err) {
      console.warn('[VANTAGE] Save data could not be read. Starting a fresh profile.', err);
      return defaults;
    }
  }

  save(immediate = false) {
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
    try { localStorage.setItem(CONFIG.saveKey, JSON.stringify(this.data)); }
    catch (err) { console.warn('[VANTAGE] Could not write save data.', err); }
  }

  reset() {
    try { localStorage.removeItem(CONFIG.saveKey); } catch { /* ignore */ }
    this.data = createDefaultSave();
    this.save(true);
  }

  flush() { this.save(true); }
}
