import { CONFIG } from '../data/config.js';
import { MISSIONS, MISSION_BY_ID, MEDAL_RANK } from '../data/missions.js';
import { TRACK_BY_ID } from '../data/tracks.js';
import { VEHICLE_BY_ID, CLASS_BY_ID } from '../data/vehicles.js';
import { MUSIC_BY_ID } from '../data/music.js';
import {
  getVehicleView, xpRewardForPlacement, getXPInfo, effectiveStats, getPaint
} from './VehicleSystem.js';
import { formatThreshold, deepClone } from './utils.js';

export const TA_REWARD_ORDER = [0, 1, 2, 3]; // cumulative credit table index = medal rank

function snapshotVehicle(view) {
  return {
    vehicleId: view.id,
    name: view.name,
    classId: view.classId,
    vpi: view.vpi,
    tierId: view.tier.id,
    paintId: view.paintId,
    upgrades: { ...view.upgrades },
    stats: { ...view.stats }
  };
}

function emptyClassRecord() {
  return { best: null, bestMedal: 'none', ghost: null, vehicleId: null, date: null };
}

export class MissionManager {
  constructor(saveManager) {
    this.saveManager = saveManager;
  }

  get save() { return this.saveManager.data; }

  getAllMissions() { return MISSIONS; }

  getMission(id) { return MISSION_BY_ID[id] || null; }

  getTrack(id) { return TRACK_BY_ID[id] || null; }

  isUnlocked(mission) {
    const req = mission.unlock || {};
    const completed = this.save.stats.missionsCompleted || 0;
    if (req.completedMissions && completed < req.completedMissions) return false;
    if (req.missionId) {
      const m = this.save.missions[req.missionId];
      const needRank = MEDAL_RANK[req.medal || 'bronze'] || 1;
      if (!m || (m.rewardRank || 0) < needRank) return false;
    }
    if (req.requiredMissions && Array.isArray(req.requiredMissions)) {
      for (const r of req.requiredMissions) {
        const m = this.save.missions[r.id];
        if (!m || (m.rewardRank || 0) < (MEDAL_RANK[r.medal || 'bronze'] || 1)) return false;
      }
    }
    return true;
  }

  getUnlockReason(mission) {
    const req = mission.unlock || {};
    const completed = this.save.stats.missionsCompleted || 0;
    if (req.completedMissions && completed < req.completedMissions) {
      return `Complete ${req.completedMissions} missions to unlock this event (${completed}/${req.completedMissions}).`;
    }
    if (req.missionId) {
      const m = this.save.missions[req.missionId];
      const needRank = MEDAL_RANK[req.medal || 'bronze'] || 1;
      if (!m || (m.rewardRank || 0) < needRank) {
        return `Earn ${(req.medal || 'bronze').toUpperCase()} in ${MISSION_BY_ID[req.missionId]?.name || req.missionId} to unlock this event.`;
      }
    }
    return 'Event requirements are not met.';
  }

  getProgress(missionId) {
    const p = this.save.missions[missionId];
    return p || {
      attempts: 0, completions: 0, best: null, bestMedal: 'none', rewardRank: 0,
      completionsByVehicle: {}, classRecords: {}, lastPlayed: null
    };
  }

  getMissionView(mission) {
    const unlocked = this.isUnlocked(mission);
    const progress = this.getProgress(mission.id);
    return {
      ...mission,
      trackDef: this.getTrack(mission.track),
      unlocked,
      lockReason: unlocked ? '' : this.getUnlockReason(mission),
      progress
    };
  }

  /** Return all unmet requirements with enough detail for the UI to explain the block. */
  checkEligibility(mission, vehicleView) {
    const reasons = [];
    if (!vehicleView) {
      return { eligible: false, reasons: [{ kind: 'vehicle', title: 'NO VEHICLE', detail: 'Select a vehicle in the garage.' }] };
    }
    if (!this.isUnlocked(mission)) {
      reasons.push({ kind: 'unlock', title: 'EVENT LOCKED', detail: this.getUnlockReason(mission) });
    }
    if (!vehicleView.owned) {
      reasons.push({ kind: 'vehicle', title: 'VEHICLE LOCKED', detail: `${vehicleView.name} is not in your garage yet. Unlock it in the garage or choose an owned vehicle.` });
    }
    const r = mission.vehicleRestrictions || {};
    if (r.vehicleId && vehicleView.id !== r.vehicleId) {
      reasons.push({ kind: 'vehicle', title: 'VEHICLE REQUIRED', detail: `This event requires the ${VEHICLE_BY_ID[r.vehicleId]?.name || r.vehicleId}.` });
    }
    if (Array.isArray(r.classes) && r.classes.length && !r.classes.includes(vehicleView.classId)) {
      const names = r.classes.map((c) => CLASS_BY_ID[c]?.name || c).join(' / ');
      reasons.push({ kind: 'class', title: 'CLASS NOT ELIGIBLE', detail: `Required class: ${names}. Your ${vehicleView.classInfo.name} class is not allowed.` });
    }
    if (r.minimumVPI !== undefined && r.minimumVPI !== null && vehicleView.vpi < r.minimumVPI) {
      reasons.push({ kind: 'vpi_min', title: 'VPI TOO LOW', detail: `Minimum VPI is ${r.minimumVPI}. Your ${vehicleView.name} is at ${vehicleView.vpi}.` });
    }
    if (r.maximumVPI !== undefined && r.maximumVPI !== null && vehicleView.vpi > r.maximumVPI) {
      reasons.push({ kind: 'vpi_max', title: 'VPI TOO HIGH', detail: `Maximum VPI is ${r.maximumVPI}. Your ${vehicleView.name} is at ${vehicleView.vpi}.` });
    }
    return { eligible: reasons.length === 0, reasons };
  }

  /** Data-driven medal lookup for missions. */
  getMedalForScore(mission, score) {
    if (score === null || score === undefined || !Number.isFinite(Number(score))) return 'none';
    const s = Number(score);
    const m = mission.medals;
    const higherIsBetter = mission.scoreType !== 'time';
    if (higherIsBetter) {
      if (s >= m.gold) return 'gold';
      if (s >= m.silver) return 'silver';
      if (s >= m.bronze) return 'bronze';
    } else {
      if (s <= m.gold) return 'gold';
      if (s <= m.silver) return 'silver';
      if (s <= m.bronze) return 'bronze';
    }
    return 'none';
  }

  /** Time Attack medals scale from the track's Sport-class baseline. */
  getTimeAttackMedals(track, classId) {
    const factor = CONFIG.trackMedalFactor[classId] ?? 1;
    return {
      bronze: Math.round(track.medals.bronze * factor),
      silver: Math.round(track.medals.silver * factor),
      gold: Math.round(track.medals.gold * factor)
    };
  }

  getTimeAttackMedal(track, classId, timeMs) {
    const m = this.getTimeAttackMedals(track, classId);
    if (timeMs <= m.gold) return 'gold';
    if (timeMs <= m.silver) return 'silver';
    if (timeMs <= m.bronze) return 'bronze';
    return 'none';
  }

  taKey(trackId, classId) { return `ta:${trackId}:${classId}`; }
  missionRecordKey(missionId, classId) { return `m:${missionId}:${classId}`; }
  leaderboardKey(trackId, classId) { return `${trackId}:${classId}`; }

  getTimeAttackRecord(trackId, classId) {
    return this.save.records[this.taKey(trackId, classId)] || null;
  }

  getMissionRecord(missionId, classId) {
    return this.save.records[this.missionRecordKey(missionId, classId)] || null;
  }

  getLeaderboard(trackId, classId) {
    return this.save.leaderboards[this.leaderboardKey(trackId, classId)] || [];
  }

  recordAttempt(missionId) {
    const m = this.save.missions[missionId] || (this.save.missions[missionId] = {
      attempts: 0, completions: 0, best: null, bestMedal: 'none', rewardRank: 0,
      completionsByVehicle: {}, classRecords: {}, lastPlayed: null
    });
    m.attempts = (m.attempts || 0) + 1;
    this.save.stats.missionsAttempted = (this.save.stats.missionsAttempted || 0) + 1;
    this.saveManager.save();
    return m;
  }

  _addLeaderboardEntry(trackId, classId, entry) {
    const key = this.leaderboardKey(trackId, classId);
    const list = this.save.leaderboards[key] || [];
    list.push(entry);
    list.sort((a, b) => a.timeMs - b.timeMs);
    this.save.leaderboards[key] = list.slice(0, 5);
    return this.save.leaderboards[key].findIndex((e) => e.runId === entry.runId) + 1;
  }

  _applyVxp(vehicleId, gain) {
    const rec = this.save.vehicles[vehicleId];
    const before = rec.xp || 0;
    const beforeInfo = getXPInfo(before);
    rec.xp = before + gain;
    const afterInfo = getXPInfo(rec.xp);
    this.save.stats.totalVxp = (this.save.stats.totalVxp || 0) + gain;
    return { before, after: rec.xp, gain, beforeInfo, afterInfo };
  }

  _addCredits(amount, reason = '') {
    const value = Math.max(0, Math.round(amount));
    this.save.credits += value;
    this.save.stats.totalCredits = (this.save.stats.totalCredits || 0) + value;
    return value;
  }

  /** Finalize a Time Attack run, update records, ghosts, rewards and VXP. */
  completeTimeAttack({ track, vehicleView, timeMs, bestLapMs, lapTimes, ghost, collisions, topSpeed, driftScore }) {
    const classId = vehicleView.classId;
    const key = this.taKey(track.id, classId);
    const prev = this.save.records[key] || null;
    const medals = this.getTimeAttackMedals(track, classId);
    const medal = this.getTimeAttackMedal(track, classId, timeMs);
    const medalRank = MEDAL_RANK[medal];
    const prevMedal = prev?.medal || 'none';
    const prevRank = MEDAL_RANK[prevMedal] || 0;
    const isPB = !prev || timeMs < prev.timeMs;
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const date = new Date().toISOString();
    const snapshot = snapshotVehicle(vehicleView);

    let position = null;
    if (isPB) {
      this.save.records[key] = {
        kind: 'time_attack', runId, trackId: track.id, trackName: track.name, classId, timeMs,
        bestLapMs, lapTimes: lapTimes || [], medal, date, ghost: ghost || null,
        vehicleId: vehicleView.id, vehicleName: vehicleView.name, vpi: vehicleView.vpi,
        tierId: vehicleView.tier.id, snapshot
      };
      this.save.stats.personalRecords = (this.save.stats.personalRecords || 0) + 1;
    }
    // Leaderboard keeps the top five runs, each with a configuration snapshot.
    position = this._addLeaderboardEntry(track.id, classId, {
      runId, timeMs, bestLapMs, lapTimes: lapTimes || [], date,
      vehicleId: vehicleView.id, vehicleName: vehicleView.name, vpi: vehicleView.vpi,
      tierId: vehicleView.tier.id, snapshot
    });

    // Rewards: pay the difference between medal tiers, once per class/track.
    const rewardKey = `taReward:${track.id}:${classId}`;
    const prevRewardRank = this.save.unlocks[rewardKey] || 0;
    const cum = CONFIG.rewards.timeAttackCumulative || [0, 150, 350, 700];
    let credits = 0;
    if (medalRank > prevRewardRank) {
      credits += (cum[medalRank] || 0) - (cum[prevRewardRank] || 0);
      this.save.unlocks[rewardKey] = medalRank;
    }
    if (isPB) credits += CONFIG.rewards.timeAttackPersonalBest || 75;
    const classMult = 1 + (vehicleView.classInfo.index - 1) * 0.05;
    credits = this._addCredits(credits * classMult, 'time attack');

    const repeatKey = `taRepeat:${vehicleView.id}:${track.id}`;
    const repeatCount = this.save.unlocks[repeatKey] || 0;
    this.save.unlocks[repeatKey] = repeatCount + 1;
    const clean = (collisions || 0) === 0;
    const xpGain = Math.round(xpRewardForPlacement(
      CONFIG.rewards.timeAttackVxpBase || 45, medal, isPB, clean, repeatCount
    ) * classMult);
    const xpResult = this._applyVxp(vehicleView.id, xpGain);
    this.save.stats.races = (this.save.stats.races || 0) + 1;
    if (clean) this.save.stats.perfectRuns = (this.save.stats.perfectRuns || 0) + 1;

    const summary = {
      mode: 'time_attack', trackId: track.id, trackName: track.name, classId, vehicleId: vehicleView.id,
      vehicleName: vehicleView.name, timeMs, bestLapMs, lapTimes: lapTimes || [], medal, prevMedal,
      isPB, previousBest: prev?.timeMs ?? null, credits, xpGain, xp: xpResult,
      rank: medalRank, prevRank: prevRewardRank, bestMedal: medal,
      leaderboardPosition: position, recordKey: key, medals, clean, snapshot
    };
    this.saveManager.save();
    return summary;
  }

  /** Finalize a mission run (any category except live Music Rally, which calls this when finished). */
  completeMission({ mission, vehicleView, timeMs, bestLapMs, lapTimes, score, scoreType, ghost, collisions, clean, topSpeed, avgSpeed, driftScore, musicScore, extra }) {
    const classId = vehicleView.classId;
    const type = scoreType || mission.scoreType;
    const finalScore = score !== undefined ? score : (type === 'time' ? timeMs : type === 'drift' ? driftScore : type === 'musicScore' ? musicScore : type === 'avgSpeed' ? avgSpeed : topSpeed);
    const medal = this.getMedalForScore(mission, finalScore);
    const medalRank = MEDAL_RANK[medal];
    const prev = this.getProgress(mission.id);
    const prevClass = prev.classRecords?.[classId] || emptyClassRecord();
    const isPB = prevClass.best === null || prevClass.best === undefined ||
      (type === 'time' ? finalScore < prevClass.best : finalScore > prevClass.best);
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const date = new Date().toISOString();
    const snapshot = snapshotVehicle(vehicleView);
    const cleanRun = clean !== undefined ? clean : (collisions || 0) === 0;

    // Record-level PB per class, with ghost playback for time/drift/speed runs.
    const recordKey = this.missionRecordKey(mission.id, classId);
    if (isPB && type !== 'musicScore') {
      this.save.records[recordKey] = {
        kind: 'mission', runId, missionId: mission.id, missionName: mission.name, category: mission.category,
        trackId: mission.track, classId, scoreType: type, best: finalScore,
        timeMs, bestLapMs, lapTimes: lapTimes || [], medal, date, ghost: ghost || null,
        vehicleId: vehicleView.id, vehicleName: vehicleView.name, vpi: vehicleView.vpi, tierId: vehicleView.tier.id, snapshot
      };
      this.save.stats.personalRecords = (this.save.stats.personalRecords || 0) + 1;
    } else if (isPB && type === 'musicScore') {
      this.save.records[recordKey] = {
        kind: 'music_rally', runId, missionId: mission.id, missionName: mission.name, category: mission.category,
        trackId: mission.track, classId, scoreType: type, best: finalScore, timeMs, medal, date,
        vehicleId: vehicleView.id, vehicleName: vehicleView.name, vpi: vehicleView.vpi, tierId: vehicleView.tier.id, snapshot
      };
    }

    const upgrade = { ...prev };
    upgrade.classRecords = { ...(prev.classRecords || {}) };
    upgrade.completionsByVehicle = { ...(prev.completionsByVehicle || {}) };
    upgrade.history = Array.isArray(prev.history) ? prev.history.slice(-4) : [];
    upgrade.attempts = prev.attempts || 0;

    const prevRewardRank = prev.rewardRank || 0;
    let credits = 0;
    if (medalRank > prevRewardRank) {
      for (let r = prevRewardRank + 1; r <= medalRank; r++) {
        const tierName = r === 3 ? 'gold' : r === 2 ? 'silver' : 'bronze';
        credits += mission.rewards[tierName] || 0;
      }
    }
    const firstCompletion = !prev.completions;
    if (isPB) credits += CONFIG.rewards.missionPersonalBestCredits || 60;
    credits = this._addCredits(credits, 'mission');

    const repeatCount = upgrade.completionsByVehicle[vehicleView.id] || 0;
    upgrade.completionsByVehicle[vehicleView.id] = repeatCount + 1;
    const xpGain = xpRewardForPlacement(mission.vxp || 60, medal, isPB, cleanRun, repeatCount);
    const xpResult = this._applyVxp(vehicleView.id, xpGain);

    upgrade.completions = (prev.completions || 0) + 1;
    upgrade.lastPlayed = date;
    if (type === 'time') {
      upgrade.bestTime = prev.bestTime === null || prev.bestTime === undefined ? finalScore : Math.min(prev.bestTime, finalScore);
    } else {
      upgrade.bestScore = Math.max(prev.bestScore ?? -Infinity, finalScore);
    }
    if (prev.best === null || prev.best === undefined || (type === 'time' ? finalScore < prev.best : finalScore > prev.best)) {
      upgrade.best = finalScore;
    }
    if (medalRank > prevRewardRank) {
      upgrade.rewardRank = medalRank;
      upgrade.bestMedal = medal;
      for (let r = prevRewardRank + 1; r <= medalRank; r++) {
        if (r === 3) this.save.stats.gold = (this.save.stats.gold || 0) + 1;
        else if (r === 2) this.save.stats.silver = (this.save.stats.silver || 0) + 1;
        else if (r === 1) this.save.stats.bronze = (this.save.stats.bronze || 0) + 1;
      }
    }
    if (firstCompletion) {
      // First completion is counted even when no medal threshold was reached.
      this.save.stats.missionsCompleted = (this.save.stats.missionsCompleted || 0) + 1;
    }
    if (isPB) {
      const cr = { ...prevClass, best: finalScore, bestMedal: medal, vehicleId: vehicleView.id, date };
      if (type !== 'musicScore') cr.ghost = ghost || null;
      upgrade.classRecords[classId] = cr;
    }
    upgrade.history.push({ date, timeMs, score: finalScore, scoreType: type, medal, vehicleId: vehicleView.id, runId });
    upgrade.history = upgrade.history.slice(-5);
    this.save.missions[mission.id] = upgrade;

    this.save.stats.races = (this.save.stats.races || 0) + 1;
    if (cleanRun) this.save.stats.perfectRuns = (this.save.stats.perfectRuns || 0) + 1;
    if (cleanRun && medal === 'gold' && (collisions || 0) === 0) this.save.unlocks[`perfect:${mission.id}`] = true;

    const summary = {
      mode: 'mission', missionId: mission.id, missionName: mission.name, category: mission.category,
      trackId: mission.track, classId, vehicleId: vehicleView.id, vehicleName: vehicleView.name,
      timeMs, bestLapMs, lapTimes: lapTimes || [], score: finalScore, scoreType: type,
      medal, prevMedal: prev.bestMedal || 'none', prevRank: prevRewardRank, rank: medalRank,
      isPB, previousBest: prevClass.best ?? null, credits, xpGain, xp: xpResult,
      clean: cleanRun, recordKey, thresholds: mission.medals, rewards: mission.rewards,
      firstCompletion, nextUnlockCount: this.save.stats.missionsCompleted, snapshot, extra: extra || null
    };
    this.saveManager.save();
    return summary;
  }

  /** For failed runs (for example a precision mission with contact). */
  recordFailure({ mission, vehicleView, reason, timeMs, scoreType }) {
    this.save.stats.races = (this.save.stats.races || 0) + 1;
    const p = this.save.missions[mission.id];
    if (p) {
      p.history = Array.isArray(p.history) ? p.history.slice(-4) : [];
      p.history.push({ date: new Date().toISOString(), failed: true, reason, timeMs });
    }
    this.saveManager.save();
    return { failed: true, reason, missionId: mission.id, vehicleId: vehicleView?.id, timeMs };
  }

  /** Next locked mission with its lock status, used in result screens. */
  getUnlockHints() {
    const completed = this.save.stats.missionsCompleted || 0;
    return MISSIONS
      .filter((m) => !this.isUnlocked(m))
      .map((m) => ({ id: m.id, name: m.name, need: m.unlock?.completedMissions || 0, completed }))
      .sort((a, b) => a.need - b.need)
      .slice(0, 2);
  }

  /** Data for the briefing screen: thresholds are formatted from mission data. */
  formatMedalThreshold(mission, key) {
    return formatThreshold(mission.medals[key], mission.scoreType);
  }

  toBriefing(mission, vehicleView) {
    const eligibility = this.checkEligibility(mission, vehicleView);
    return {
      mission,
      eligibility,
      track: this.getTrack(mission.track),
      thresholds: {
        bronze: this.formatMedalThreshold(mission, 'bronze'),
        silver: this.formatMedalThreshold(mission, 'silver'),
        gold: this.formatMedalThreshold(mission, 'gold')
      },
      music: mission.audio ? MUSIC_BY_ID[mission.audio] : null
    };
  }
}

export { snapshotVehicle, deepClone };
