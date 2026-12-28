import { VehiclePhysics } from './VehiclePhysics.js';
import { findStartTransform } from './TrackGeometry.js';
import { GhostRecorder, GhostPlayback } from './GhostRecorder.js';
import { BeatSynchronizer } from './BeatSynchronizer.js';
import { RallyShow } from './RallyShow.js';
import { CameraController } from './CameraController.js';
import { MUSIC_BY_ID } from '../data/music.js';
import { CONFIG } from '../data/config.js';
import { clamp, damp } from './utils.js';

const PHYSICS_STEP = 1 / 120;
const COUNTDOWN_SECONDS = 3.0;

/**
 * Owns a single race: fixed-step simulation, timing, checkpoints, laps, ghosts,
 * Music Rally scoring, pause/resume, and the completion summary.
 */
export class RaceManager {
  constructor({ saveManager, missionManager, audio, input, view, callbacks = {} }) {
    this.saveManager = saveManager;
    this.missionManager = missionManager;
    this.audio = audio;
    this.input = input;
    this.view = view;
    this.cb = callbacks;
    this.state = 'idle';
    this.paused = false;
    this.config = null;
    this.physics = null;
    this.accumulator = 0;
    this.prevReset = false;
    this.visualRoll = 0;
    this.visualPitch = 0;
    this._boundKey = null;
  }

  get save() { return this.saveManager.data; }
  get isActive() { return ['loading', 'countdown', 'running'].includes(this.state); }
  get isFinished() { return ['finished', 'failed'].includes(this.state); }

  /**
   * Build the race world and enter the countdown.
   * Async because Music Rally probes for the supplied soundtrack before starting.
   */
  async start(config) {
    this.cb = { ...this.cb, ...(config.callbacks || {}) };
    this.config = config;
    this.vehicleView = config.vehicleView;
    this.type = config.type;
    this.mission = config.mission || null;
    this.trackDef = config.trackDef;
    this.trackId = this.trackDef.id;
    this.settings = this.save.settings.gameplay;
    this.isMusic = this.type === 'mission' && this.mission?.category === 'music_rally';
    this.musicTrack = this.isMusic ? (MUSIC_BY_ID[this.mission.audio] || null) : null;
    this.musicMode = 'beatClock';
    this.musicWarning = '';
    this.laps = this.mission ? Math.max(1, this.mission.laps || 1) : this.trackDef.laps;
    if (this.isMusic) this.laps = 99;
    this.checkpoints = this.trackDef.checkpoints || [];
    this.cpCount = this.checkpoints.length;

    // Reset run state before any await, so no stale HUD can leak through.
    this.state = 'loading';
    this.paused = false;
    this.accumulator = 0;
    this.simTime = 0;
    this.countdown = COUNTDOWN_SECONDS;
    this.goFlash = 0;
    this.distance = 0;
    this.driftScore = 0;
    this.driftRate = 0;
    this.musicScore = 0;
    this.topSpeed = 0;
    this.lastProgress = 0.996;
    this.lapsDone = 0;
    this.nextCpIndex = 0;
    this.cpSplits = [];
    this.lapTimes = [];
    this.lastLapStart = 0;
    this.lastLapMs = null;
    this.bestLapMs = null;
    this.ghostDelta = null;
    this.collisions = 0;
    this.collisionCooldown = 0;
    this.wrongWay = false;
    this.wrongWayTime = 0;
    this.lastMeasureScored = -1;
    this.lastSectionName = null;
    this.beatState = null;
    this.beatSync = null;
    this.show = null;
    this.showState = null;
    this.summary = null;
    this.failReason = '';
    this.prevReset = false;
    this.ghostPB = new GhostPlayback([]);
    this.ghostMesh = null;

    this.audio.setVolumes(this.save.settings.audio);
    this.audio.stopAllRaceAudio();
    this.audio.stopMusic();

    if (this.isMusic && this.musicTrack) {
      const res = await this.audio.startRally(this.musicTrack);
      this.musicMode = res.mode;
      this.musicWarning = res.error || '';
      // Keep the soundtrack silent through the countdown; it starts in sync with GO.
      this.audio.pauseRally();
      this.audio.seekRally(0);
    }

    // Load the class personal-best ghost before the run starts.
    let ghostSamples = null;
    if (this.type === 'time_attack') {
      ghostSamples = this.missionManager.getTimeAttackRecord(this.trackId, this.vehicleView.classId)?.ghost || null;
    } else if (this.mission && !this.isMusic) {
      const cls = this.missionManager.getProgress(this.mission.id).classRecords?.[this.vehicleView.classId];
      ghostSamples = cls?.ghost || this.missionManager.getMissionRecord(this.mission.id, this.vehicleView.classId)?.ghost || null;
    }
    this.previousGhost = new GhostPlayback(ghostSamples || []);
    this.ghostPB = this.previousGhost;
    if (!this.previousGhost.empty) this.audio.sfx('ghostIn');

    this.race = this.view.prepareRace({
      trackDef: this.trackDef,
      vehicleView: this.vehicleView,
      ghostSamples: this.previousGhost.empty ? null : ghostSamples,
      graphics: this.save.settings.graphics
    });
    this.world = this.race.world;
    this.carMesh = this.race.car;
    this.carMesh.rotation.order = 'YXZ';
    this.ghostMesh = this.race.ghost;
    this.camera = this.race.camera;
    this.locator = this.world.locator;
    this.geo = this.world.geo;
    this.locator.hint = this.geo.N - 1;

    this.physics = new VehiclePhysics(this.vehicleView.stats);
    const start = findStartTransform(this.geo);
    this.startTransform = start;
    this.physics.reset(start.position, start.yaw);
    const startLoc = this.locator.locate(this.physics.position, this.locator.hint);
    this.physics.position.y = startLoc.sample.pos.y + 0.025;
    this.lastProgress = startLoc.progress;
    this.physics.position.z += 0.0;

    this.recorder = new GhostRecorder({ maxSeconds: this.isMusic ? 380 : 600 });
    this.recorder.reset();
    this.cameraCtrl = new CameraController(this.camera, this.settings);
    this.cameraCtrl.start?.(this.physics);
    this.visualRoll = 0;
    this.visualPitch = 0;

    // Timing records for HUD comparison.
    this._computeReference();
    if (this.type === 'mission') this.missionManager.recordAttempt(this.mission.id);

    if (this.isMusic && this.musicTrack) {
      this.beatSync = new BeatSynchronizer(this.musicTrack, this.mission, this.audio);
      // Scripted environmental show for the Metropolis night district (building lights, city events,
      // camera field of view). The Fraud Layer track runs its own environment show without camera
      // movement (src/world/fraudTheme.js + src/systems/FraudController.js).
      this.show = this.trackDef?.theme === 'fraud' ? null : new RallyShow(this.musicTrack, this.beatSync.measures);
      // The clock starts at GO. Before that the HUD must show STANDBY, not the end of the song.
      this.beatState = null;
      this.showState = null;
      this.lastSectionName = null;
    }

    // Audio layers.
    if (!this.isMusic) this.audio.startMusic('race');
    this.audio.startEngine(this.vehicleView.base.engineAudio);
    this.audio.updateAmbient(this.trackDef.theme, true);

    this._syncVisualImmediate();
    this.cameraCtrl.snap(this.physics);
    this.world.update(0, 0, null, 0);
    this.state = 'countdown';
    this.countdown = COUNTDOWN_SECONDS;
    this._lastCountdownBeep = 4;
    this.cb.onStart?.(this.getHudState());
    this._emitHud();
    return { musicMode: this.musicMode, musicWarning: this.musicWarning };
  }

  _computeReference() {
    if (this.type === 'time_attack') {
      const prev = this.missionManager.getTimeAttackRecord(this.trackId, this.vehicleView.classId);
      this.reference = {
        eventName: this.trackDef.name,
        subtitle: `TIME ATTACK  //  ${this.vehicleView.classInfo.name.toUpperCase()} CLASS`,
        thresholds: this.missionManager.getTimeAttackMedals(this.trackDef, this.vehicleView.classId),
        scoreType: 'time',
        previousBest: prev?.timeMs ?? null
      };
    } else {
      const prog = this.missionManager.getProgress(this.mission.id);
      const cls = prog.classRecords?.[this.vehicleView.classId];
      this.reference = {
        eventName: this.mission.name,
        subtitle: `${CONFIG.categories[this.mission.category]?.label.toUpperCase() || this.mission.category.toUpperCase()}  //  ${CONFIG.difficulty[this.mission.difficulty]?.label.toUpperCase() || ''}`,
        thresholds: this.mission.medals,
        scoreType: this.mission.scoreType,
        previousBest: cls?.best ?? null
      };
    }
  }

  _startGo() {
    this.state = 'running';
    this.simTime = 0;
    this.accumulator = 0;
    this.goFlash = 0.9;
    this.lastLapStart = 0;
    this.audio.sfx('go');
    if (this.isMusic) {
      if (this.musicMode === 'audio') this.audio.resumeRally();
      this.beatSync?.start();
      this.beatState = this.beatSync?.getState() || null;
      this.showState = this.show ? this.show.update(this.beatState) : null;
      this.lastSectionName = this.beatState?.section?.name || null;
    }
    this.cb.onGo?.();
  }

  update(dt) {
    if (!this.physics || ['idle', 'loading', 'finished', 'failed'].includes(this.state)) return;
    const stepDt = Math.min(0.05, Math.max(0, dt));
    if (this.paused) return;

    if (this.state === 'countdown') {
      this.countdown -= stepDt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this._startGo();
      }
      const cdNumber = Math.ceil(Math.max(0, this.countdown));
      if (this.countdown > 0 && cdNumber < this._lastCountdownBeep) {
        this._lastCountdownBeep = cdNumber;
        if (cdNumber >= 1 && cdNumber <= 3) this.audio.sfx('countdown');
      }
      const info = { countdown01: clamp(1 - this.countdown / COUNTDOWN_SECONDS, 0, 1), drifting: false, offRoad: false, steer: 0, fovBoost: 0 };
      this.cameraCtrl.update(stepDt, this.physics, info);
      this.view.setRaceState({ beatState: null, activeCheckpoint: 0, show: null });
      this.audio.updateVehicle({ speedKmh: 0, rpm: 0.12, throttle: 0, brake: 0, speedRatio: 0, drifting: false, slip: 0 });
      this._emitHud();
      return;
    }

    if (this.state !== 'running') return;

    const drive = this.input.getDrive();
    if (drive.reset && !this.prevReset && this.state === 'running') this._resetToTrack();
    this.prevReset = drive.reset;

    this.accumulator += stepDt;
    let steps = 0;
    while (this.accumulator >= PHYSICS_STEP && this.state === 'running' && steps < 12) {
      this._step(PHYSICS_STEP, drive);
      this.accumulator -= PHYSICS_STEP;
      steps++;
    }
    if (this.accumulator > PHYSICS_STEP * 8) this.accumulator = PHYSICS_STEP; // recover from a long stall

    if (this.state === 'running') {
      if (this.goFlash > 0) this.goFlash = Math.max(0, this.goFlash - stepDt);

      // Ghost playback for the previous personal best.
      if (this.ghostMesh && !this.ghostPB.empty) {
        const gs = this.ghostPB.atTime(this.simTime);
        if (gs) {
          this.ghostMesh.visible = true;
          this.ghostMesh.position.set(gs.x, gs.y, gs.z);
          this.ghostMesh.rotation.y = gs.yaw;
        } else {
          this.ghostMesh.visible = false;
        }
      }
      if (!this.ghostPB.empty) {
        const gt = this.ghostPB.timeAtDistance(this.distance);
        this.ghostDelta = gt === null ? null : (this.simTime - gt) * 1000;
      } else {
        this.ghostDelta = null;
      }

      // Music Rally beat state and measure / section bonuses.
      if (this.isMusic && this.beatSync) {
        const bs = this.beatSync.update();
        this.beatState = bs;
        if (this.show) {
          this.showState = this.show.update(bs);
          if (this.showState.shake > 0 && this.cameraCtrl) this.cameraCtrl.addShake(this.showState.shake);
        }
        if (bs.beatEvent) {
          if (this.musicMode === 'beatClock') this.audio.sfx(bs.beatInMeasure === 0 ? 'beatAccent' : 'beat');
        }
        if (bs.beatEvent && bs.measure > this.lastMeasureScored && bs.measure >= 0 && bs.measure < bs.totalMeasures) {
          this.musicScore += 25;
          this.lastMeasureScored = bs.measure;
          this.cb.onMeasure?.({ measure: bs.measure, total: bs.totalMeasures, section: bs.section });
        }
        const sname = bs.section?.name || null;
        if (sname && this.lastSectionName !== null && sname !== this.lastSectionName) {
          this.musicScore += 150;
          this.cb.onSection?.({ name: sname, accent: bs.section.accent, measure: bs.measure });
        }
        if (sname) this.lastSectionName = sname;
        if (bs.finished) {
          this.simTime = Math.max(this.simTime, bs.seconds);
          this.beatState = bs;
          this._finishRace();
        }
      }

      if (this.state === 'running') {
        const info = {
          countdown01: null,
          drifting: this.physics.driftActive,
          offRoad: this.physics.offRoad,
          steer: this.physics.steer,
          fovBoost: this.showState?.fovBoost || 0
        };
        this.cameraCtrl.update(stepDt, this.physics, info);
        this.view.setRaceState({
          beatState: this.beatState,
          activeCheckpoint: this.nextCpIndex < this.cpCount ? this.nextCpIndex : -1,
          show: this.showState
        });
        this.audio.updateVehicle({
          speedKmh: this.physics.speedKmh,
          rpm: this.physics.rpmNormalized,
          throttle: this.physics.throttle,
          brake: this.physics.brake,
          speedRatio: clamp(this.physics.speedKmh / Math.max(1, this.vehicleView.stats.topSpeed), 0, 1),
          drifting: this.physics.driftActive,
          slip: clamp(Math.abs(this.physics.lateralSpeed) * 0.085, 0, 1)
        });
      }
    }

    this._syncCarVisual(stepDt);
    if (this.state === 'running') this.recorder.record(this.simTime, {
      x: this.physics.position.x, y: this.physics.position.y, z: this.physics.position.z,
      yaw: this.physics.yaw, speed: this.physics.speed, distance: this.distance
    });
    this._emitHud();
  }

  _step(dt, drive) {
    const p = this.physics;
    const half = this.trackDef.width / 2;
    const before = this.locator.locate(p.position, this.locator.hint);
    const offRoad = Math.abs(before.lateral) > half - 0.35;
    // Gameplay steering sensitivity setting scales the steering request without touching VPI.
    const steerScale = clamp(this.settings?.steeringSensitivity ?? 1, 0.5, 1.5);
    const scaledDrive = steerScale === 1 ? drive : { ...drive, steer: clamp((drive.steer || 0) * steerScale, -1, 1) };
    const out = p.step(dt, scaledDrive, { offRoad });

    let loc = this.locator.locate(p.position, this.locator.hint);
    const limit = half + 0.82;
    let collided = false;
    if (Math.abs(loc.lateral) > limit) {
      const s = loc.sample;
      const over = loc.lateral - Math.sign(loc.lateral) * limit;
      p.position.x -= s.right.x * over;
      p.position.z -= s.right.z * over;
      p.speed *= 0.70;
      p.lateralSpeed *= -0.25;
      p.yawRate *= 0.45;
      p.yaw -= Math.sign(loc.lateral) * 0.02;
      p.driftActive = false;
      p.driftTime = 0;
      collided = true;
      loc = this.locator.locate(p.position, this.locator.hint);
    }
    p.position.y = loc.sample.pos.y + 0.025;
    this.locator.hint = loc.index;

    this.simTime += dt;
    this.distance += Math.max(0, p.speed) * dt;
    this.driftRate = out.driftScoreRate;
    if (out.drifting) this.driftScore += out.driftScoreRate * dt;
    this.topSpeed = Math.max(this.topSpeed, p.speedKmh);

    // Music Rally driving score: speed, drift angle and checkpoint bonuses.
    if (this.isMusic) {
      const kmh = Math.min(p.speedKmh, this.vehicleView.stats.topSpeed);
      this.musicScore += kmh * 0.55 * dt;
      if (out.drifting) this.musicScore += out.driftScoreRate * 0.22 * dt;
    }

    if (collided) {
      if (this.collisionCooldown <= 0) {
        this.collisions++;
        this.collisionCooldown = 0.35;
        this.cameraCtrl.addShake(0.85);
        this.audio.sfx('collision');
        if (this.settings.vibration) this.input.rumble(0.85, 120);
        this.cb.onCollision?.({ collisions: this.collisions });
        if (this.type === 'mission' && this.mission.failOnCollision) {
          this._fail('CONTACT DETECTED — RUN INVALID');
          return;
        }
      }
    } else {
      this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    }

    // Sequential checkpoints.
    const progress = loc.progress;
    if (this.nextCpIndex < this.cpCount) {
      const frac = this.checkpoints[this.nextCpIndex];
      if (progress >= frac && progress < frac + 0.125 && p.speed > 0.5) {
        const splitMs = (this.simTime - this.lastLapStart) * 1000;
        this.cpSplits.push({ index: this.nextCpIndex, splitMs, totalMs: this.simTime * 1000 });
        this.nextCpIndex++;
        if (this.isMusic) this.musicScore += 300;
        this.audio.sfx('checkpoint');
        if (this.settings.vibration) this.input.rumble(0.25, 45);
        this.cb.onCheckpoint?.({ number: this.nextCpIndex, total: this.cpCount, splitMs, timeMs: this.simTime * 1000 });
      }
    }

    // Start/finish line crossing and lap counting.
    let wrapped = false;
    if (this.lastProgress > 0.8 && progress < 0.2) {
      wrapped = true;
      const lapTimeMs = (this.simTime - this.lastLapStart) * 1000;
      if (this.nextCpIndex >= this.cpCount) {
        const rounded = Math.round(lapTimeMs);
        this.lapTimes.push(rounded);
        this.lastLapMs = rounded;
        this.bestLapMs = this.bestLapMs === null ? rounded : Math.min(this.bestLapMs, rounded);
        this.lastLapStart = this.simTime;
        this.lapsDone++;
        if (!this.isMusic) {
          this.cb.onLap?.({ lap: this.lapsDone, total: this.laps, lapTimeMs: rounded, bestLapMs: this.bestLapMs });
          if (this.lapsDone >= this.laps) {
            this._finishRace();
            return;
          }
        }
      }
      this.nextCpIndex = 0;
      this.cpSplits = [];
    }

    // Wrong-way detection (only while actually driving backwards).
    const forwardDelta = wrapped ? (progress - this.lastProgress + 1) : (progress - this.lastProgress);
    if (forwardDelta < -0.00004 && p.speed > 4) this.wrongWayTime += dt;
    else this.wrongWayTime = Math.max(0, this.wrongWayTime - dt * 1.8);
    this.wrongWay = this.wrongWayTime > 1.0;
    this.lastProgress = progress;

    // Failure conditions configured in mission data.
    if (this.type === 'mission' && this.mission) {
      if (this.mission.timeLimitMs && this.simTime * 1000 > this.mission.timeLimitMs) {
        this._fail('TIME LIMIT EXPIRED');
        return;
      }
      if (this.mission.maxCollisions !== undefined && this.collisions > this.mission.maxCollisions) {
        this._fail('TOO MUCH CONTACT — RUN INVALID');
        return;
      }
    }
  }

  _resetToTrack() {
    const p = this.physics;
    const loc = this.locator.locate(p.position, this.locator.hint);
    const s = loc.sample;
    const pos = { x: s.pos.x, y: s.pos.y + 0.025, z: s.pos.z };
    p.reset(pos, s.heading);
    this.locator.locate(p.position, loc.index);
    this.lastProgress = this.locator.locate(p.position, loc.index).progress;
    this.wrongWayTime = 0;
    this.wrongWay = false;
    this.cameraCtrl.snap(p);
    this.visualRoll = 0; this.visualPitch = 0;
    this.audio.sfx('back');
    this.cb.onReset?.();
  }

  _syncVisualImmediate() {
    const p = this.physics;
    this.carMesh.position.set(p.position.x, p.position.y, p.position.z);
    this.carMesh.rotation.set(0, p.yaw, 0);
    this.carMesh.userData.update?.({ steer: 0, speed: 0, brake: 0, drifting: false }, 0.016);
  }

  _syncCarVisual(dt) {
    const p = this.physics;
    const d = Math.min(0.05, dt);
    const targetRoll = clamp(p.lateralSpeed * 0.007 + p.steer * 0.022, -0.065, 0.065);
    const targetPitch = clamp((p.brake - p.throttle) * 0.013, -0.022, 0.022);
    const stiffness = p.stats.suspensionStiffness || 0.5;
    const damping = p.stats.suspensionDamping || 0.5;
    const rate = 5 + stiffness * 8 + damping * 4;
    this.visualRoll = damp(this.visualRoll, targetRoll, rate, d);
    this.visualPitch = damp(this.visualPitch, targetPitch, rate, d);
    this.carMesh.position.set(p.position.x, p.position.y, p.position.z);
    this.carMesh.rotation.set(this.visualPitch, p.yaw, this.visualRoll);
    this.carMesh.userData.update?.({
      steer: p.steer, speed: p.speed, brake: p.brake, drifting: p.driftActive, handbrake: p.handbrake
    }, d);
  }

  getHudState() {
    const p = this.physics;
    const ref = this.reference || { eventName: '', subtitle: '', thresholds: null, scoreType: 'time', previousBest: null };
    const scoreValue = ref.scoreType === 'time' ? Math.round(this.simTime * 1000)
      : ref.scoreType === 'drift' ? Math.round(this.driftScore)
      : ref.scoreType === 'topSpeed' ? Math.round(this.topSpeed)
      : ref.scoreType === 'avgSpeed' ? Math.round(this.simTime > 0 ? (this.distance / this.simTime) * 3.6 : 0)
      : Math.round(this.musicScore);
    return {
      state: this.state, paused: this.paused, type: this.type, isMusic: this.isMusic,
      eventName: ref.eventName, subtitle: ref.subtitle, trackName: this.trackDef?.name || '',
      trackTheme: this.trackDef?.theme || 'metropolis',
      lap: this.isMusic ? this.lapsDone + 1 : Math.min(this.lapsDone + 1, this.laps), totalLaps: this.laps, lapsDone: this.lapsDone,
      cp: this.nextCpIndex, cpCount: this.cpCount, nextCpFraction: this.nextCpIndex < this.cpCount ? this.checkpoints[this.nextCpIndex] : null,
      speedKmh: Math.round(p?.speedKmh || 0), gear: p?.gear || 1, rpm: p?.rpmNormalized || 0,
      throttle: p?.throttle || 0, brake: p?.brake || 0, drifting: p?.driftActive || false, driftTime: p?.driftTime || 0,
      driftScore: Math.round(this.driftScore), driftRate: this.driftRate,
      slip: p ? clamp(Math.abs(p.lateralSpeed) / (Math.abs(p.speed) + 2), 0, 0.7) : 0,
      timeMs: Math.round(this.simTime * 1000),
      countdown: this.state === 'countdown' ? Math.max(1, Math.ceil(this.countdown)) : 0,
      countdownRaw: this.countdown, goFlash: this.goFlash,
      delta: this.ghostDelta, bestLapMs: this.bestLapMs, lastLapMs: this.lastLapMs, lapTimes: this.lapTimes,
      previousBest: ref.previousBest, thresholds: ref.thresholds, scoreType: ref.scoreType, scoreValue,
      topSpeed: Math.round(this.topSpeed), musicScore: Math.round(this.musicScore), beatState: this.beatState,
      musicMode: this.musicMode, musicWarning: this.musicWarning,
      wrongWay: this.wrongWay, collisions: this.collisions, ghostActive: !this.ghostPB.empty,
      progress: this.lastProgress, trackLength: this.geo?.length || 0,
      classId: this.vehicleView?.classId, vehicleName: this.vehicleView?.name,
      driftLimitMs: this.mission?.timeLimitMs || null
    };
  }

  _emitHud() {
    if (this.cb.onHud) this.cb.onHud(this.getHudState());
  }

  _finishRace() {
    if (this.state !== 'running') return;
    this.state = 'finished';
    this.accumulator = 0;
    const clean = this.collisions === 0;
    const timeMs = Math.max(1, Math.round(this.simTime * 1000));
    const bestLapMs = this.lapTimes.length ? Math.min(...this.lapTimes) : timeMs;
    const avgSpeed = this.simTime > 0 ? (this.distance / this.simTime) * 3.6 : 0;
    const common = {
      timeMs, bestLapMs, lapTimes: this.lapTimes.slice(),
      ghost: this.isMusic ? null : this.recorder.export(),
      collisions: this.collisions, clean, topSpeed: this.topSpeed, avgSpeed,
      driftScore: this.driftScore, musicScore: this.musicScore
    };

    // Save distance before building the summary so failures cannot leave it unflushed.
    this.save.stats.distanceKm = (this.save.stats.distanceKm || 0) + this.distance / 1000;

    let summary;
    if (this.type === 'time_attack') {
      summary = this.missionManager.completeTimeAttack({
        track: this.trackDef, vehicleView: this.vehicleView, ...common
      });
      summary.eventName = this.trackDef.name;
    } else {
      const st = this.mission.scoreType;
      const score = st === 'time' ? timeMs
        : st === 'drift' ? Math.round(this.driftScore)
        : st === 'topSpeed' ? Math.round(this.topSpeed)
        : st === 'avgSpeed' ? Math.round(avgSpeed)
        : Math.round(this.musicScore);
      summary = this.missionManager.completeMission({
        mission: this.mission, vehicleView: this.vehicleView, ...common, score, scoreType: st
      });
      summary.eventName = this.mission.name;
    }
    summary.isMusic = this.isMusic;
    summary.musicMode = this.musicMode;
    summary.musicWarning = this.musicWarning;
    summary.topSpeed = Math.round(this.topSpeed);
    summary.avgSpeed = Math.round(avgSpeed);
    summary.driftScore = Math.round(this.driftScore);
    summary.collisions = this.collisions;
    summary.distanceKm = +(this.distance / 1000).toFixed(2);
    summary.bestLapMs = this.lapTimes.length ? Math.min(...this.lapTimes) : timeMs;
    summary.lapTimes = this.lapTimes.slice();
    this.summary = summary;

    this.audio.stopEngine();
    this.audio.stopMusic();
    if (this.isMusic) this.audio.stopRally();
    // One supplied result stinger, then the crowd reaction and the reward chime.
    const medal = summary.medal || 'none';
    if (summary.firstCompletion) this.audio.sfx('achievement');
    else if (medal === 'gold') this.audio.sfx('champion');
    else this.audio.sfx('finish');
    const crowd = medal === 'gold' ? (summary.isPB ? 'applauseMax' : 'applauseHuge')
      : medal === 'silver' ? 'applauseBig'
      : medal === 'bronze' ? 'applause' : null;
    if (crowd) setTimeout(() => { if (this.state === 'finished') this.audio.sfx(crowd); }, 620);
    if (summary.credits > 0) setTimeout(() => { if (this.state === 'finished') this.audio.sfx('cash'); }, 1250);
    if (this.settings.vibration) this.input.rumble(0.55, 180);
    this._emitHud();
    this.cb.onFinish?.(summary);
  }

  _fail(reason) {
    if (this.state !== 'running') return;
    this.state = 'failed';
    this.accumulator = 0;
    this.failReason = reason;
    const summary = this.missionManager.recordFailure({
      mission: this.mission, vehicleView: this.vehicleView, reason,
      timeMs: Math.round(this.simTime * 1000), scoreType: this.mission?.scoreType
    });
    summary.eventName = this.mission?.name || '';
    summary.isMusic = this.isMusic;
    this.summary = summary;
    this.audio.stopEngine();
    this.audio.stopMusic();
    if (this.isMusic) this.audio.stopRally();
    this.audio.sfx('error');
    setTimeout(() => { if (this.state === 'failed') this.audio.sfx('boo'); }, 220);
    this._emitHud();
    this.cb.onFail?.(summary);
  }

  /** Pause the live run. Safe to call in countdown or running states. */
  pause() {
    if (this.paused || !['countdown', 'running'].includes(this.state)) return false;
    this.paused = true;
    this.audio.stopEngine();
    this.audio.stopMusic();
    this.audio.updateVehicle({ speedKmh: 0, rpm: 0.1, throttle: 0, brake: 0, speedRatio: 0, drifting: false, slip: 0 });
    if (this.state === 'running') this.beatSync?.pause();
    this._emitHud();
    return true;
  }

  /** Resume from pause, restoring music and engine layers in sync. */
  resume() {
    if (!this.paused) return false;
    this.paused = false;
    this.prevReset = this.input.getDrive().reset;
    this.audio.startEngine(this.vehicleView.base.engineAudio);
    if (!this.isMusic) this.audio.startMusic('race');
    if (this.state === 'running') this.beatSync?.resume();
    this._emitHud();
    return true;
  }

  /** Abandon the current run and stop all its audio. */
  abort() {
    const wasLive = ['countdown', 'running'].includes(this.state);
    this.state = 'idle';
    this.paused = false;
    this.beatSync?.stop?.();
    this.audio.stopAllRaceAudio();
    this.audio.stopMusic();
    if (wasLive && this.ghostPB && !this.ghostPB.empty) this.audio.sfx('ghostOut');
  }
}
