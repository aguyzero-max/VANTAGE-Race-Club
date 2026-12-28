import { CONFIG } from '../data/config.js';
import { VEHICLES, VEHICLE_BY_ID, VEHICLE_CLASSES, CLASS_BY_ID } from '../data/vehicles.js';
import { clamp, formatScore } from './utils.js';

const CLASS_COST = { street: 0.8, sport: 0.95, muscle: 0.9, super: 1.15, hyper: 1.3, drift: 0.95, special: 1.45 };

export const PROFILE_KEYS = ['acceleration', 'topSpeed', 'cornering', 'braking', 'grip', 'powerToWeight'];
export const PROFILE_LABELS = {
  acceleration: 'Acceleration',
  topSpeed: 'Top Speed',
  cornering: 'Cornering',
  braking: 'Braking',
  grip: 'Grip & Traction',
  powerToWeight: 'Power / Weight'
};

export const BASE_STATS = [
  'mass', 'power', 'accel', 'topSpeed', 'braking', 'steeringSensitivity', 'steeringResponse',
  'grip', 'driftGrip', 'driftStrength', 'driftInit', 'suspensionStiffness', 'suspensionDamping',
  'downforce', 'drag', 'gears'
];

export function defaultUpgrades() {
  return Object.fromEntries(Object.keys(CONFIG.upgrades).map((k) => [k, 0]));
}

/** Apply upgrade stages to a copy of the base vehicle stats. */
export function effectiveStats(vehicle, upgrades = {}) {
  const base = Object.fromEntries(BASE_STATS.map((k) => [k, vehicle[k]]));
  const stats = { ...base };
  for (const [catId, cfg] of Object.entries(CONFIG.upgrades)) {
    const level = clamp(Number(upgrades?.[catId]) || 0, 0, cfg.maxLevel);
    if (!level) continue;
    const e = cfg.effect;
    for (const [key, value] of Object.entries(e)) {
      if (key.endsWith('Pct')) {
        const stat = key.slice(0, -3);
        if (stat in stats) stats[stat] = base[stat] * (1 + value * level);
      } else if (key in stats) {
        stats[key] += value * level;
      }
    }
  }
  // Physical clamps keep extreme upgrade stacks sensible.
  stats.accel = clamp(stats.accel, 3, 24);
  stats.topSpeed = clamp(stats.topSpeed, 100, 460);
  stats.braking = clamp(stats.braking, 8, 58);
  stats.grip = clamp(stats.grip, 5, 15);
  stats.driftGrip = clamp(stats.driftGrip, 0.55, 4.2);
  stats.steeringResponse = clamp(stats.steeringResponse, 3.5, 14);
  stats.steeringSensitivity = clamp(stats.steeringSensitivity, 0.65, 1.35);
  stats.downforce = clamp(stats.downforce, 0.1, 3.2);
  stats.drag = clamp(stats.drag, 0.15, 0.6);
  stats.mass = Math.max(600, stats.mass);
  stats.power = Math.max(60, stats.power);
  return stats;
}

/** Convert real performance characteristics into six 0–100 attribute ratings. */
export function computeProfile(stats) {
  const { ranges, corneringWeights } = CONFIG.vpi;
  const norm = (value, [min, max]) => clamp(((value - min) / (max - min)) * 100, 0, 100);
  const powerToWeightRaw = stats.power / (stats.mass / 1000);
  const cornering =
    norm(stats.steeringSensitivity, ranges.steeringSensitivity) * corneringWeights.steeringSensitivity +
    norm(stats.steeringResponse, ranges.steeringResponse) * corneringWeights.steeringResponse +
    norm(stats.grip, ranges.grip) * corneringWeights.grip +
    norm(stats.downforce, ranges.downforce) * corneringWeights.downforce;
  return {
    acceleration: norm(stats.accel, ranges.acceleration),
    topSpeed: norm(stats.topSpeed, ranges.topSpeed),
    cornering: clamp(cornering, 0, 100),
    braking: norm(stats.braking, ranges.braking),
    grip: norm(stats.grip, ranges.grip),
    powerToWeight: norm(powerToWeightRaw, ranges.powerToWeight),
    raw: {
      accel: stats.accel,
      topSpeed: stats.topSpeed,
      cornering,
      braking: stats.braking,
      grip: stats.grip,
      powerToWeight: powerToWeightRaw
    }
  };
}

/** VPI = intercept + (weighted normalized performance × multiplier), clamped to the configured range. */
export function computeVPI(profile) {
  const { weights, scale } = CONFIG.vpi;
  let base = 0;
  for (const key of PROFILE_KEYS) base += profile[key] * weights[key];
  return Math.round(clamp(scale.intercept + base * scale.multiplier, scale.min, scale.max));
}

export function getTier(vpi) {
  const tiers = CONFIG.tiers;
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (vpi >= tiers[i].min) return tiers[i];
  }
  return tiers[0];
}

export function nextTier(vpi) {
  const tier = getTier(vpi);
  return CONFIG.tiers.find((t) => t.min > tier.min) || null;
}

export function getXPInfo(xp = 0) {
  const levels = CONFIG.xpLevels;
  let index = 0;
  for (let i = 0; i < levels.length; i++) if (xp >= levels[i].xp) index = i;
  const current = levels[index];
  const next = levels[index + 1] || null;
  const span = next ? next.xp - current.xp : 1;
  return {
    xp,
    level: current.level,
    name: current.name,
    currentThreshold: current.xp,
    nextThreshold: next ? next.xp : null,
    nextName: next ? next.name : null,
    progress: next ? clamp((xp - current.xp) / span, 0, 1) : 1,
    toNext: next ? Math.max(0, next.xp - xp) : 0
  };
}

export function normalizePaintId(vehicle, paintId) {
  if (paintId && paintId !== 'default' && CONFIG.paints.some((p) => p.id === paintId)) return paintId;
  const match = CONFIG.paints.find((p) => p.hex.toLowerCase() === String(vehicle.paint).toLowerCase());
  return match ? match.id : 'electric';
}

export function getPaint(paintId) {
  return CONFIG.paints.find((p) => p.id === paintId) || CONFIG.paints[0];
}

export function isPaintUnlocked(save, vehicleId, paint) {
  if (!paint.level) return true;
  const xpInfo = getXPInfo(save.vehicles[vehicleId]?.xp || 0);
  return xpInfo.level >= paint.level;
}

export function upgradeCost(vehicle, category, currentLevel) {
  const cfg = CONFIG.upgrades[category];
  if (!cfg) return 0;
  return Math.round(cfg.baseCost * (CLASS_COST[vehicle.class] || 1) * (currentLevel + 1) / 50) * 50;
}

/** Complete view of a vehicle with upgrades, VPI, tier, paint and VXP applied. */
export function getVehicleView(save, vehicleId) {
  const vehicle = VEHICLE_BY_ID[vehicleId];
  if (!vehicle) return null;
  const rec = save.vehicles[vehicleId];
  const upgrades = { ...defaultUpgrades(), ...(rec?.upgrades || {}) };
  const stats = effectiveStats(vehicle, upgrades);
  const profile = computeProfile(stats);
  const vpi = computeVPI(profile);
  const tier = getTier(vpi);
  const baseProfile = computeProfile(Object.fromEntries(BASE_STATS.map((k) => [k, vehicle[k]])));
  const baseVPI = computeVPI(baseProfile);
  const paintId = normalizePaintId(vehicle, rec?.paint);
  return {
    id: vehicle.id, base: vehicle, classId: vehicle.class, classInfo: CLASS_BY_ID[vehicle.class],
    name: vehicle.name, tagline: vehicle.tagline, model: vehicle.model,
    owned: rec?.owned ?? !vehicle.unlock?.credits,
    upgrades, stats, profile, baseProfile, vpi, baseVPI, tier, paintId, paint: getPaint(paintId),
    xp: rec?.xp || 0, xpInfo: getXPInfo(rec?.xp || 0),
    unlockCost: vehicle.unlock?.credits || 0
  };
}

export function getAllVehicleViews(save) {
  return VEHICLES.map((v) => getVehicleView(save, v.id));
}

export function getClassVehicles(save, classId = 'all') {
  return getAllVehicleViews(save).filter((v) => classId === 'all' || v.classId === classId);
}

export function getGarageStats(save) {
  const views = getAllVehicleViews(save);
  return {
    total: views.length,
    owned: views.filter((v) => v.owned).length,
    bestVPI: Math.max(...views.filter((v) => v.owned).map((v) => v.vpi), 0),
    totalLevels: views.reduce((sum, v) => sum + v.xpInfo.level, 0)
  };
}

export function xpRewardForPlacement(base, medal, isPB, clean, repeatCount = 0) {
  const v = CONFIG.rewards.vxp;
  let gain = base + (medal === 'gold' ? v.gold : medal === 'silver' ? v.silver : medal === 'bronze' ? v.bronze : 0);
  if (isPB) gain += v.personalBest;
  if (clean) gain += v.clean;
  // Diminishing returns stop repeated easy runs from becoming the fastest way to level up.
  gain = Math.max(5, Math.round(gain * (1 / (1 + 0.35 * Math.max(0, repeatCount)))));
  return gain;
}

export function describeReward(v) {
  return `${formatScore(v)} CR`;
}

export { VEHICLE_CLASSES, VEHICLES };
