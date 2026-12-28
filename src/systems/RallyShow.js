// Music Rally environmental show.
//
// Turns the musical state (measure, beat, section) into lighting, city and camera cues.
// A song can describe its show in data/music.js:
//
//   show: {
//     red: '#ff1628',          // colour the city turns during red cues (optional)
//     cues: [
//       { fromMeasure, toMeasure, ...fields }
//     ]
//   }
//
// Measures are 0-based (bar = measure + 1). fromMeasure is included, toMeasure is the first
// measure after the cue. All cue fields are optional:
//   wave:      { depth, period, length, ramp }  slow radial building waves (depth = share of tower height)
//   pump:      { depth, spread }                towers dip on every quarter-note beat, lagged by distance
//   jolt:      milliseconds | true              towers snap back up with a short hop and a camera jolt
//   red:       0..1                             blend building lights, sky and fog toward red
//   flash:     number                           building light flash gain on every beat
//   fov:       degrees | { from, to }           extra camera field of view (ramps across the cue)
//   shake:     number                           camera shake impulse when the cue starts
//   shakeBeat: number                           extra camera shake on every beat inside the cue
//
// Building lights always take the colour of the current section; a cue's `red` overrides it.
// This module is free of THREE and DOM so it can be checked headlessly.

import { clamp, smoothstep } from './utils.js';

const DEFAULT_RED = '#ff1628';
const DEFAULT_JOLT_MS = 900;

/** Slow wave dip in metres for a tower `dist` metres from the city centre. */
export function cityWaveDip(wave, sinceCue, dist, height) {
  const length = Math.max(1, wave.length ?? 250);
  const period = Math.max(0.2, wave.period ?? 5);
  const phase = (dist / length) * Math.PI * 2 - (sinceCue / period) * Math.PI * 2;
  const w = Math.pow(Math.max(0, 0.5 - 0.5 * Math.cos(phase)), 1.5);
  const ramp = smoothstep(0, Math.max(0.05, wave.ramp ?? 2.5), sinceCue);
  return (wave.depth ?? 0.5) * height * w * ramp;
}

/** Beat-locked pump dip in metres. `quarterBeat` counts quarter notes (in x/8 metres, 2 written beats). */
export function cityPumpDip(pump, quarterBeat, dist, maxDist, height) {
  const spread = pump.spread ?? 1.5;
  const q = quarterBeat - (dist / Math.max(1, maxDist)) * spread;
  const frac = q - Math.floor(q);
  return (pump.depth ?? 0.6) * height * Math.pow(1 - frac, 2.4);
}

/** Short upward hop (metres) while the jolt envelope runs from 1 down to 0. */
export function cityJoltLift(jolt, height) {
  if (!(jolt > 0)) return 0;
  return height * 0.05 * Math.sin(Math.PI * (1 - jolt)) * jolt;
}

export class RallyShow {
  constructor(musicTrack = null, measures = []) {
    const show = musicTrack?.show;
    this.hasShow = !!show;
    this.redHex = show?.red || DEFAULT_RED;
    this.cues = Array.isArray(show?.cues)
      ? show.cues
        .filter((c) => c && Number.isFinite(c.fromMeasure) && Number.isFinite(c.toMeasure) && c.toMeasure > c.fromMeasure)
        .slice()
        .sort((a, b) => a.fromMeasure - b.fromMeasure)
      : [];
    this.measures = measures || [];
    this._cue = null;
  }

  _cueAt(measure) {
    for (const c of this.cues) {
      if (measure >= c.fromMeasure && measure < c.toMeasure) return c;
    }
    return null;
  }

  _cueStartTime(cue) {
    const m = this.measures[cue.fromMeasure];
    if (m) return m.startTime;
    // No measure table (should not happen): fall back to a fixed 2 s measure.
    return cue.fromMeasure * 2;
  }

  _cueEndTime(cue) {
    const end = this.measures[cue.toMeasure];
    if (end) return end.startTime;
    const last = this.measures[this.measures.length - 1];
    if (last) return last.endTime;
    return cue.toMeasure * 2;
  }

  /** Empty state for frames without a beat grid (countdown, preview, non-music races). */
  _empty(active = false, beat = null) {
    return {
      active, color: beat?.accent || null, red: 0, redHex: this.redHex, flash: 0,
      fovBoost: 0, shake: 0, mode: 'normal', wave: null, pump: null, jolt: 0,
      sinceCue: 0, cue: null
    };
  }

  /** Call once per frame with the BeatSynchronizer state. Returns the environment state. */
  update(beat) {
    if (!beat) {
      this._cue = null;
      return this._empty(false);
    }
    const out = this._empty(true, beat);
    const measure = Math.max(0, Math.floor(beat.measure ?? 0));
    const cue = this._cueAt(measure);
    out.cue = cue;
    if (!cue) {
      this._cue = null;
      return out;
    }
    const start = this._cueStartTime(cue);
    const end = this._cueEndTime(cue);
    const dur = Math.max(1e-3, end - start);
    const adjusted = beat.adjustedSeconds ?? beat.seconds ?? 0;
    const since = Math.max(0, adjusted - start);
    const progress = clamp(since / dur, 0, 1);
    out.sinceCue = since;

    if (cue.red) out.red = clamp(cue.red, 0, 1);
    if (cue.flash) out.flash = cue.flash;
    if (cue.wave) {
      out.mode = 'wave';
      out.wave = {
        depth: cue.wave.depth ?? 0.5,
        period: cue.wave.period ?? 5,
        length: cue.wave.length ?? 250,
        ramp: cue.wave.ramp ?? 2.5
      };
    } else if (cue.pump) {
      out.mode = 'pump';
      out.pump = { depth: cue.pump.depth ?? 0.6, spread: cue.pump.spread ?? 1.5 };
    }
    if (cue.fov !== undefined) {
      if (typeof cue.fov === 'number') out.fovBoost = cue.fov;
      else {
        const from = cue.fov.from ?? 0;
        const to = cue.fov.to ?? from;
        out.fovBoost = from + (to - from) * smoothstep(0, 1, progress);
      }
    }
    if (cue.jolt) {
      const ms = typeof cue.jolt === 'number' ? cue.jolt : DEFAULT_JOLT_MS;
      const jp = clamp(since / (ms / 1000), 0, 1);
      out.jolt = jp < 1 ? 1 - jp : 0;
    }

    // Camera shake impulses: one when a cue starts, plus optional beat-locked pulses.
    if (cue !== this._cue) {
      this._cue = cue;
      if (cue.shake) out.shake = cue.shake;
      else if (cue.jolt) out.shake = 0.95;
      else if (cue.pump) out.shake = 0.5;
    }
    if (cue.shakeBeat && beat.beatEvent) {
      const rise = out.wave ? 0.45 + 0.55 * progress : 1;
      out.shake = Math.max(out.shake, cue.shakeBeat * rise);
    }
    return out;
  }
}
