import { wrapAngle } from './utils.js';

/** Records compact ghost samples at 20 Hz. Time is race time in seconds. */
export class GhostRecorder {
  constructor({ maxSeconds = 600, interval = 0.05 } = {}) {
    this.maxSeconds = maxSeconds;
    this.interval = interval;
    this.samples = [];
    this.lastT = -Infinity;
  }

  reset() {
    this.samples = [];
    this.lastT = -Infinity;
  }

  /** Call every physics/render update. Samples are limited by time, not by frame count. */
  record(t, { x, y, z, yaw, speed, distance }) {
    if (t > this.maxSeconds) return;
    if (t - this.lastT < this.interval - 1e-6) return;
    this.lastT = t;
    this.samples.push({
      t: Math.round(t * 1000) / 1000,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 1000) / 1000,
      s: Math.round(speed * 100) / 100,
      d: Math.round(distance * 100) / 100
    });
  }

  export() {
    return this.samples.slice();
  }
}

/** Interpolates a recorded ghost for playback and split comparison. */
export class GhostPlayback {
  constructor(samples = []) {
    this.samples = Array.isArray(samples) ? samples : [];
  }

  get empty() { return this.samples.length === 0; }
  get duration() { return this.empty ? 0 : this.samples[this.samples.length - 1].t; }
  get finishDistance() { return this.empty ? 0 : this.samples[this.samples.length - 1].d; }

  /** State at a given race time. Returns null if playback has ended. */
  atTime(t) {
    const s = this.samples;
    if (!s.length || t > s[s.length - 1].t + 0.05) return null;
    if (t <= s[0].t) return { ...s[0] };
    // Binary search for the last sample with time <= t.
    let lo = 0, hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s[mid].t <= t) lo = mid; else hi = mid - 1;
    }
    const a = s[lo];
    const b = s[Math.min(lo + 1, s.length - 1)];
    const span = b.t - a.t || 1;
    const k = Math.max(0, Math.min(1, (t - a.t) / span));
    return {
      t,
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      z: a.z + (b.z - a.z) * k,
      yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k,
      s: a.s + (b.s - a.s) * k,
      d: a.d + (b.d - a.d) * k
    };
  }

  /** Race time at which the ghost reached a given travelled distance. */
  timeAtDistance(distance) {
    const s = this.samples;
    if (!s.length) return null;
    if (distance <= s[0].d) return s[0].t;
    if (distance >= s[s.length - 1].d) return s[s.length - 1].t;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid].d < distance) lo = mid + 1; else hi = mid;
    }
    const b = s[lo];
    const a = s[Math.max(0, lo - 1)];
    const span = b.d - a.d || 1;
    const k = (distance - a.d) / span;
    return a.t + (b.t - a.t) * k;
  }
}
