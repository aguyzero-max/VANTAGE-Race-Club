// Fraud Layer show controller. Drives every moving part of the Fraud theme from the song's
// measure / beat / section markers: which environment is present, how fast the rings turn,
// how far the pocket rings slide into the corridor, lighting mix, slams, debris and gravity flips.
// All reactivity is environmental: no camera movement is produced here.

import { clamp, damp, lerp, smoothstep, seededRandom } from './utils.js';
import { fraudPhaseAt, fraudChaosSubAt, fraudDominantAt } from './FraudShow.js';

const BROKEN_CHANDELIERS = new Set([2, 5, 9, 11]);
const RATE = {
  hotelSpeed: 2.2, officeScale: 4.0, officeSpeed: 3.2, officeFlip: 2.4, officeLift: 3.0,
  martScale: 4.0, martSpeed: 3.2, martTilt: 3.0, martLift: 3.0, warm: 4.5, cold: 4.5,
  portalOut: 4.5, portalIn: 4.5, sag: 1.2, ripple: 1.6, sway: 3.0, tumble: 2.5, freezerOpen: 1.2,
  vending: 6.0, shelf: 5.5
};

export class FraudController {
  constructor(o) {
    this.o = o;
    this.cur = {
      hotelAng: 0, officeAng: 0, martAng: 0, hotelSpeed: 0.022, officeSpeed: 0, martSpeed: 0,
      officeScale: 1, martScale: 1, officeFlip: 0, officeLift: 0, martTilt: 0, martLift: 0,
      warm: 0.95, cold: 0.1, portalOut: 0, portalIn: 0, sag: 0, ripple: 0.12, sway: 1,
      tumble: 0, inward: 0, freezerOpen: 0, vending: 0, shelf: 0, ripT: 0
    };
    this.phaseId = null; this.subId = null; this.dom = 'hotel';
    this.crash = 0; this.pulse = 0;
    this.slam = [0, 0, 0];
    this.chKick = new Array(o.chandeliers.length).fill(0);
    this.broken = false; this.appliedBroken = null;
    this.vendKick = 0; this.shelfKick = 0; this.vendOn = false; this.shelfOn = false;
    this.rnd = seededRandom(4242);
    this.codaShatter = false; this.codaReset = false;
    this.blockIdx = -1; this.failDone = false;
    this.carAngle = 0; this.visShown = true;
    this.status = { phase: 'opening', dom: 'hotel', measure: 0, sub: null };
  }

  /** Called by TrackWorld.update(dt, t, beatState, preview). */
  update(dt, t, beat, preview) {
    dt = Math.min(0.05, Math.max(0, dt || 0));
    if (preview) { this._scripted(dt, t, this._previewTargets(t)); return; }
    if (!beat || beat.measure < 0) { this._scripted(dt, t, this._idleTargets(t)); return; }
    const o = this.o;
    const kp = o.env.keyLight.position;
    this.carAngle = Math.atan2(kp.x - o.cx, kp.z - o.cz);
    const m = Math.max(0, Math.floor(beat.measure));
    const phase = fraudPhaseAt(m);
    const sub = fraudChaosSubAt(m);
    const dom = fraudDominantAt(m);
    if (phase.id !== this.phaseId) this._enter(phase, sub, dom);
    if (sub && sub.id !== this.subId) { this.subId = sub.id; this.crash = 1; }
    if (dom !== this.dom) { this.dom = dom; this.crash = 1; if (phase.id === 'chaos' || phase.id === 'reassembly') this._burst(5); }
    this.status = { phase: phase.id, dom, measure: m, sub: sub ? sub.id : null };

    const phaseT = Math.max(0, (beat.adjustedSeconds ?? 0) - phase.startTime);
    const prog = clamp(phaseT / Math.max(0.1, phase.endTime - phase.startTime), 0, 1);
    const local = m - phase.fromMeasure;
    const bp = clamp(beat.beatPhase ?? 0, 0, 1);
    const energy = beat.energy ?? 0.8;
    const beatPulse = Math.pow(1 - bp, 2.0) * energy;
    const event = !!beat.beatEvent;
    const pulses = Math.max(1, beat.beatsPerMeasure || 4);
    const barEnd = event && beat.beatInMeasure === pulses - 1;
    const quarter = (beat.beatFloat || 0) * (beat.timeSignature && beat.timeSignature[1] === 8 ? 0.5 : 1);
    const T = {
      hotelSpeed: 0.02, officeScale: 1, martScale: 1, officeSpeed: 0, martSpeed: 0, officeFlip: 0,
      officeLift: 0, martTilt: 0, martLift: 0, warm: 0.95, cold: 0.1, portalOut: 0, portalIn: 0,
      sag: 0, ripple: 0.15, sway: 1, tumble: 0, freezerOpen: 0, vending: 0, shelf: 0, inward: 0
    };
    const c = { m, phase, phaseT, prog, local, beatPulse, event, barEnd, quarter, energy, T, barFrac: clamp((beat.measurePhase ?? 0) / pulses, 0, 1) };
    if (phase.id === 'opening') this._opening(c);
    else if (phase.id === 'development') this._development(c);
    else if (phase.id === 'collapse') this._collapse(c);
    else if (phase.id === 'reassembly') this._reassembly(c);
    else if (phase.id === 'chaos') this._chaos(c);
    else if (phase.id === 'return') this._return(c);
    else this._coda(c);
    if (barEnd) for (let i = 0; i < this.chKick.length; i++) this.chKick[i] = Math.max(this.chKick[i], 0.45 + 0.55 * this.rnd());
    if (event) this.pulse = 1;
    this._scripted(dt, t, T, beatPulse);
  }

  // ---- Phase entry and timelines -----------------------------------------------------------------

  _enter(phase, sub, dom) {
    this.phaseId = phase.id; this.subId = sub ? sub.id : null; this.dom = dom; this.crash = 1;
    if (phase.id === 'coda') { this.codaShatter = false; this.codaReset = false; }
    if (phase.id === 'return') { this.blockIdx = -1; this.failDone = false; }
    if (phase.id === 'development') { this.vendOn = false; this.shelfOn = false; }
  }

  _opening(c) {
    const { T, m, beatPulse } = c;
    T.hotelSpeed = 0.022 + 0.02 * smoothstep(8, 24, m);
    T.ripple = 0.1 + 0.3 * smoothstep(8, 22, m) + (this.broken ? 0.1 : 0);
    T.warm = 0.95 + beatPulse * 0.12; T.cold = 0.2;
    T.sway = 1 + beatPulse * 1.1;
    // Two outer bays stay open so the office pocket room is visible from the first second.
    T.portalOut = 0.22; T.portalIn = 0;
  }

  _development(c) {
    const { T, m, beatPulse, phaseT } = c;
    const run = m >= 36; // the 13/8 and 15/8 run in FRACTURE (bars 37-44, 1:24.33-1:42.67)
    T.hotelSpeed = 0.04 + 0.1 * smoothstep(24, 44, m);
    T.portalOut = 0.3 + 0.7 * smoothstep(24, 32, m);
    T.portalIn = run ? 0.4 + 0.6 * smoothstep(36, 41, m) : 0;
    T.cold = 0.3 + 0.35 * smoothstep(24, 34, m) + (run ? 0.15 * beatPulse : 0);
    T.warm = 1.0 + (run ? 0.15 * Math.sin(phaseT * 0.9) : 0);
    T.ripple = 0.3 + 0.25 * smoothstep(24, 40, m) + (run ? 0.25 : 0);
    T.sway = 1.3 + beatPulse * 1.8 + (run ? 0.8 : 0);
    // The rooms creep into the corridor: office from the outer wall, supermarket from the inner wall.
    T.officeScale = 1 - 0.08 * smoothstep(24, 44, m);
    T.martScale = 1 + 0.08 * smoothstep(30, 44, m);
    const vOn = m >= 28;
    if (vOn && !this.vendOn) { this.vendOn = true; this.vendKick = 1; }
    if (run && !this.shelfOn) { this.shelfOn = true; this.shelfKick = 1; }
    T.vending = vOn ? 1 : 0; T.shelf = run ? 1 : 0;
  }

  _collapse(c) {
    const { T, phaseT, prog, beatPulse, event, barEnd } = c;
    const sag = smoothstep(0, 4, phaseT);
    T.hotelSpeed = 0.008; T.sway = 0.7 + beatPulse * 1.2;
    T.sag = sag; T.ripple = 0.2 + 0.25 * sag;
    T.officeScale = 0.92 - 0.07 * prog; T.martScale = 1.08 + 0.08 * prog;
    T.officeLift = -0.5 * prog; T.martTilt = 0.07 * prog;
    T.freezerOpen = smoothstep(1.5, 10, phaseT);
    T.portalOut = 1; T.portalIn = 1;
    T.warm = 0.55 - 0.12 * prog + 0.1 * beatPulse; T.cold = 0.4 + 0.15 * beatPulse;
    T.vending = 1; T.shelf = 1;
    if (event && this.rnd() < 0.55) this._spawnDebris('tile');
    if (barEnd) { this._spawnDebris('tile'); this._spawnDebris('box'); }
  }

  _reassembly(c) {
    const { T, local, phaseT, beatPulse, energy, quarter, event, barEnd, m } = c;
    const dir = Math.floor(local / 2) % 2 === 0 ? 1 : -1;
    T.hotelSpeed = 0.2 + 0.12 * Math.sin(phaseT * 0.6);
    T.officeScale = 0.86 + 0.03 * Math.sin(phaseT * 2.3 + local);
    T.officeSpeed = dir * (0.42 + 0.2 * energy);
    T.martScale = 1.15 + 0.03 * Math.sin(phaseT * 2.6 + 1.3);
    T.martSpeed = -dir * (0.36 + 0.16 * energy);
    T.martTilt = 0.035 * Math.sin(phaseT * 3.1);
    T.officeLift = 0.25 + 0.2 * Math.sin(phaseT * 2.9);
    const strobeOn = Math.floor(quarter + 1e-6) % 2 === 0;
    T.warm = (strobeOn ? 1.15 : 0.35) + beatPulse * 0.2;
    T.cold = (strobeOn ? 0.2 : 1.1) + beatPulse * 0.2;
    T.portalOut = 1; T.portalIn = 1;
    T.ripple = 0.55; T.sway = 2.2 + beatPulse * 3.2; T.tumble = 0.6; T.freezerOpen = 0.35;
    if (barEnd) { this.slam[Math.floor(local) % 3] = 1; this._spawnDebris('box'); }
    if (event && this.rnd() < 0.4) this._spawnDebris(fraudDominantAt(m) === 'office' ? 'tile' : 'box');
  }

  _chaos(c) {
    const { T, phaseT, local, beatPulse, event, barEnd, m, phase } = c;
    const sub = fraudChaosSubAt(m);
    const eclipse = sub && sub.id === 'eclipse';
    const dom = fraudDominantAt(m);
    const slow = eclipse ? 0.3 : 1;
    const domOffice = dom === 'office', domMart = dom === 'mart', domHotel = dom === 'hotel';
    T.hotelSpeed = 0.16 * slow;
    // When the office ring is flipped its ceiling is the floor near road height: keep it just outside the road.
    T.officeScale = eclipse ? (domOffice ? 0.975 : 0.985) : (domOffice ? 0.8 : 0.92) + 0.025 * Math.sin(phaseT * 1.7);
    T.martScale = (domMart ? 1.2 : 1.06) + 0.025 * Math.sin(phaseT * 1.9 + 0.8);
    const dir = Math.floor((m - phase.fromMeasure) / 2) % 2 === 0 ? 1 : -1;
    T.officeSpeed = dir * 0.34 * slow * (domOffice && !eclipse ? 1.25 : 0.8);
    T.martSpeed = -T.officeSpeed * 0.85;
    T.officeFlip = eclipse ? 1 : 0;
    T.martTilt = (domMart ? 0.07 : 0.03) * Math.sin(phaseT * 1.3) + (eclipse ? 0.16 : 0);
    T.officeLift = eclipse ? 0.1 : (domOffice ? 0.35 : 0.15 * Math.sin(phaseT * 2.1));
    T.martLift = eclipse ? 0.25 : 0;
    const dim = eclipse ? 0.72 : 1;
    T.warm = (domHotel ? 1.05 : (domMart ? 0.55 : 0.4)) * dim + beatPulse * 0.2;
    T.cold = (domOffice ? 1.05 : (domMart ? 0.95 : 0.3)) * dim + beatPulse * 0.2;
    T.portalOut = 1; T.portalIn = 1;
    T.ripple = 0.5; T.sway = 1.8 + beatPulse * 2.8;
    T.tumble = eclipse ? 0.8 : 1; T.freezerOpen = 0.5;
    if (barEnd) this.slam[Math.floor(local) % 3] = 1;
    if (event && this.rnd() < 0.6) { const r = this.rnd(); this._spawnDebris(r < 0.4 ? 'tile' : (r < 0.8 ? 'box' : 'carpet')); }
  }

  _return(c) {
    const { T, local, phaseT, beatPulse, event, barEnd, barFrac } = c;
    const blockT = (local % 4) + barFrac;
    const blockIdx = Math.floor(local / 4);
    const locking = 1 - smoothstep(0.9, 1.35, blockT);
    if (blockIdx !== this.blockIdx) { this.blockIdx = blockIdx; this.failDone = false; this.crash = Math.max(this.crash, 0.7); }
    if (!this.failDone && blockT >= 1.35) {
      this.failDone = true; this.crash = 1; this._burst(4);
      this._spawnDebris('tile'); this._spawnDebris('box');
    }
    T.hotelSpeed = 0.022 + (1 - locking) * 0.08;
    T.officeScale = 0.99 - (1 - locking) * 0.02;
    T.martScale = 1.01 + (1 - locking) * 0.06;
    T.officeSpeed = (1 - locking) * 0.25 * Math.sin(phaseT * 0.9);
    T.martSpeed = -(1 - locking) * 0.22 * Math.sin(phaseT * 1.1 + 0.6);
    T.officeFlip = 1;
    T.officeLift = 0.2 + 0.3 * (1 - locking);
    T.martTilt = 0.05 * (1 - locking) * Math.sin(phaseT * 1.4);
    T.warm = (locking ? 1.0 : 0.7) + beatPulse * 0.2; T.cold = (locking ? 0.25 : 0.55) + beatPulse * 0.2;
    T.portalOut = 1; T.portalIn = 1;
    T.ripple = 0.6 - 0.3 * locking; T.sway = 1.8 + beatPulse * 2.6;
    T.tumble = 0.35; T.freezerOpen = 0.4; T.vending = 1; T.shelf = 1;
    if (barEnd) this.slam[Math.floor(local) % 3] = 1;
    if (event && this.rnd() < 0.5) this._spawnDebris(this.rnd() < 0.5 ? 'tile' : 'box');
  }

  _coda(c) {
    const { T, phaseT, beatPulse, event } = c;
    const shatterAt = 2.35, resetAt = 2.95;
    if (!this.codaReset && phaseT >= resetAt) { this.codaReset = true; this._resetToOpening(); this.crash = 1; return; }
    if (this.codaReset) {
      T.hotelSpeed = 0.022; T.ripple = 0.22; T.warm = 0.95 + beatPulse * 0.12; T.cold = 0.1;
      T.sway = 1 + beatPulse; T.portalOut = 0.2; T.vending = 0; T.shelf = 0; T.inward = 0;
      return;
    }
    if (!this.codaShatter && phaseT >= shatterAt) {
      this.codaShatter = true; this.crash = 1; this._burst(10);
      for (let i = 0; i < 10; i++) this._spawnDebris(i % 3 === 0 ? 'carpet' : (i % 3 === 1 ? 'tile' : 'box'), true);
    }
    if (this.codaShatter) {
      T.inward = 1; T.hotelSpeed = 1.5; T.officeSpeed = -1.5; T.martSpeed = 1.8;
      T.officeScale = 0.9; T.martScale = 1.1; T.officeFlip = 0; T.officeLift = 0.3; T.martTilt = 0.2;
      T.warm = 1.2; T.cold = 1.0; T.portalOut = 1; T.portalIn = 1; T.ripple = 0.7; T.sway = 2;
      T.tumble = 0.6; T.freezerOpen = 0.5; T.vending = 1; T.shelf = 1;
      return;
    }
    const inw = smoothstep(0.15, shatterAt, phaseT);
    T.inward = inw;
    T.hotelSpeed = 0.5 + 1.2 * inw; T.officeSpeed = -0.7 - 1.0 * inw; T.martSpeed = 0.8 + 1.1 * inw;
    T.officeScale = 0.9; T.martScale = 1.1; T.officeFlip = 0.5; T.officeLift = 0.3; T.martTilt = 0.2;
    T.warm = 1.1 + beatPulse * 0.3; T.cold = 1.0 + beatPulse * 0.3;
    T.portalOut = 1; T.portalIn = 1; T.ripple = 0.7; T.sway = 2 + beatPulse * 3;
    T.tumble = 0.6; T.freezerOpen = 0.5; T.vending = 1; T.shelf = 1;
    if (event) { this._spawnDebris('tile'); this._spawnDebris('box'); }
  }

  _resetToOpening() {
    Object.assign(this.cur, {
      hotelAng: 0, officeAng: 0, martAng: 0, hotelSpeed: 0.022, officeSpeed: 0, martSpeed: 0,
      officeScale: 1, martScale: 1, officeFlip: 0, officeLift: 0, martTilt: 0, martLift: 0,
      warm: 0.95, cold: 0.2, portalOut: 0.22, portalIn: 0, sag: 0, ripple: 0.22, sway: 1,
      tumble: 0, inward: 0, freezerOpen: 0, vending: 0, shelf: 0
    });
    this.broken = true; this.codaShatter = false;
    for (const d of this.o.debris) { d.active = false; d.mesh.visible = false; }
    for (const L of this.o.loose) { L.active = false; L.obj.visible = false; }
    for (let k = 0; k < this.slam.length; k++) this.slam[k] = 0;
    this.vendOn = false; this.shelfOn = false;
  }

  _previewTargets(t) {
    return {
      hotelSpeed: 0.07, officeScale: 0.9 + 0.02 * Math.sin(t * 0.6), martScale: 1.1 + 0.02 * Math.sin(t * 0.5 + 1),
      officeSpeed: 0.1, martSpeed: -0.08, officeFlip: 0, officeLift: 0, martTilt: 0.02 * Math.sin(t * 0.4),
      martLift: 0, warm: 0.95, cold: 0.85, portalOut: 1, portalIn: 1, sag: 0, ripple: 0.35, sway: 1.2,
      tumble: 0, freezerOpen: 0.25, vending: 1, shelf: 1, inward: 0
    };
  }

  _idleTargets(t) {
    return {
      hotelSpeed: 0.022, officeScale: 1, martScale: 1, officeSpeed: 0, martSpeed: 0, officeFlip: 0,
      officeLift: 0, martTilt: 0, martLift: 0, warm: 0.95, cold: 0.2,
      portalOut: 0.22, portalIn: 0, sag: 0, ripple: 0.14 + (this.broken ? 0.1 : 0) + 0.03 * Math.sin(t * 0.8),
      sway: 1 + 0.15 * Math.sin(t * 0.9), tumble: 0, freezerOpen: 0, vending: 0, shelf: 0, inward: 0
    };
  }

  // ---- Shared damping and visuals ------------------------------------------------------------------

  _scripted(dt, t, T, beatPulse = 0) {
    const o = this.o, cur = this.cur, rnd = this.rnd;
    this.crash = Math.max(0, this.crash - dt * 2.2);
    this.vendKick = Math.max(0, this.vendKick - dt * 2.4);
    this.shelfKick = Math.max(0, this.shelfKick - dt * 2.4);
    if (T.inward !== undefined) cur.inward = T.inward;
    for (const k in RATE) if (T[k] !== undefined) cur[k] = damp(cur[k], T[k], RATE[k], dt);
    cur.hotelAng += cur.hotelSpeed * dt;
    cur.officeAng += cur.officeSpeed * dt;
    cur.martAng += cur.martSpeed * dt;
    cur.ripT += dt * (0.35 + 0.9 * cur.ripple);
    for (let k = 0; k < this.slam.length; k++) this.slam[k] = Math.max(0, this.slam[k] - dt * 4.5);

    const hidden = this.codaShatter;
    const inw = cur.inward, shrink = 1 - 0.9 * inw;
    const { hotel, office, mart } = o;
    if (this.visShown !== !hidden) { this.visShown = !hidden; hotel.visible = !hidden; office.visible = !hidden; mart.visible = !hidden; }
    hotel.rotation.y = cur.hotelAng; hotel.scale.setScalar(shrink);
    office.rotation.y = cur.officeAng; office.rotation.x = cur.officeFlip * Math.PI;
    office.position.y = cur.officeLift + cur.officeFlip * o.OFF_H;
    office.scale.set(cur.officeScale * shrink, 1, cur.officeScale * shrink);
    mart.rotation.y = cur.martAng; mart.rotation.z = cur.martTilt; mart.position.y = cur.martLift;
    mart.scale.set(cur.martScale * shrink, 1, cur.martScale * shrink);

    // Broken corridor (after the coda reset).
    if (this.appliedBroken !== this.broken) {
      this.appliedBroken = this.broken;
      for (const c of o.chandeliers) {
        c.dim = this.broken && BROKEN_CHANDELIERS.has(c.idx);
        c.bulbs.material = c.dim ? o.mats.warmDim : o.mats.warm;
      }
      for (const d of o.fragileDoors) d.visible = !this.broken;
    }
    // Chandeliers: uneven pendulum sway; bar-end kicks added by update().
    for (let i = 0; i < o.chandeliers.length; i++) {
      const c = o.chandeliers[i];
      this.chKick[i] *= Math.exp(-1.9 * dt);
      const amp = cur.sway * c.ecc * 0.085 + this.chKick[i] * c.ecc * 0.5;
      c.pivot.rotation.x = Math.sin(t * c.f1 + c.ph) * amp + Math.sin(t * 6.9 + c.ph) * amp * 0.2 * this.pulse;
      c.pivot.rotation.z = Math.cos(t * c.f2 + c.ph * 1.9) * amp * 0.85 + (c.dim ? 0.24 : 0);
      c.body.position.y = c.dim ? -1.0 : 0;
    }
    // Carpet ripple and sag (vertex displacement on the visible strips outside the road).
    const attr = o.carpet.mesh.geometry.attributes.position;
    const arr = attr.array, base = o.carpet.base;
    if (!hidden) {
      const rip = cur.ripple, sag = cur.sag, rt = cur.ripT;
      for (let i = 0; i < arr.length; i += 3) {
        const x = base[i], z = base[i + 2];
        const r = Math.hypot(x, z);
        const e = clamp((Math.abs(r - o.R) - 12.4) / (o.HW - 12.4), 0, 1);
        if (e <= 0) { arr[i + 1] = base[i + 1]; continue; }
        const a = Math.atan2(x, z);
        const w = Math.sin(a * 9 + r * 0.12 - rt * 2.1) * 0.6 + Math.sin(a * 17 - r * 0.08 + rt * 1.4) * 0.4;
        const rippleY = rip * 0.42 * (0.2 + 0.8 * e) * w;
        const dip = sag * 1.25 * Math.sin(Math.PI * e) * (0.55 + 0.45 * Math.sin(a * 12 + 0.7));
        arr[i + 1] = base[i + 1] + rippleY - dip;
      }
      attr.needsUpdate = true;
    }
    // Portals: every bay has its own lag, so the doors open one after another.
    const showPortals = !hidden;
    for (const p of o.portalsOut) {
      const open = clamp((cur.portalOut - p.lag) / (1 - p.lag), 0, 1);
      p.dark.visible = open < 0.12 && showPortals; p.glow.visible = open > 0.02 && showPortals;
    }
    for (const p of o.portalsIn) {
      const open = clamp((cur.portalIn - p.lag) / (1 - p.lag), 0, 1);
      p.dark.visible = open < 0.12 && showPortals; p.glow.visible = open > 0.02 && showPortals;
    }
    const fl = 0.42 + 0.3 * beatPulse + 0.5 * this.crash + 0.12 * Math.sin(t * 41) * Math.sin(t * 17);
    o.mats.glowOffice.opacity = clamp((0.2 + 0.8 * cur.portalOut) * fl, 0, 0.9);
    o.mats.glowMart.opacity = clamp((0.2 + 0.8 * cur.portalIn) * fl, 0, 0.9);

    // Lighting: warm decaying hotel light against cold fluorescent light.
    const flick = 0.82 + 0.18 * Math.sin(t * 41) * Math.sin(t * 17.3);
    const cold = clamp(cur.cold, 0, 1.4), warm = clamp(cur.warm, 0, 1.4);
    const mix = cold / (warm + cold + 1e-4);
    const E = o.env;
    E.hemi.color.setRGB(lerp(1.0, 0.62, mix), lerp(0.7, 0.8, mix), lerp(0.5, 1.0, mix));
    E.hemi.intensity = 0.45 + 0.4 * (warm * 0.55 + cold * 0.4) * (0.85 + 0.15 * mix * flick);
    E.keyLight.color.setRGB(lerp(1.0, 0.72, mix), lerp(0.76, 0.85, mix), lerp(0.52, 1.0, mix));
    E.keyLight.intensity = 0.55 + 0.6 * warm + 0.35 * cold;
    E.fog.color.setRGB(lerp(0.085, 0.055, mix), lerp(0.045, 0.075, mix), lerp(0.04, 0.1, mix));
    const coldL = clamp(cold, 0, 1.3);
    o.officeLight.intensity = 1.9 * coldL * flick + 0.5 * this.crash;
    o.mats.warm.color.setRGB(1.0, 0.76, 0.46).multiplyScalar(0.35 + 0.75 * clamp(warm, 0, 1.3));
    o.mats.panel.color.setRGB(0.86, 0.94, 1.0).multiplyScalar(0.3 + 0.8 * coldL * flick);
    o.mats.martFluoro.color.setRGB(0.9, 0.97, 1.0).multiplyScalar(0.35 + 0.8 * coldL * flick);
    o.mats.freezerFront.color.setRGB(0.75, 0.9, 1.0).multiplyScalar(0.45 + 0.6 * coldL);

    // Cubicle slam.
    for (let k = 0; k < o.clusters.length; k++) {
      const c = o.clusters[k], kick = this.slam[k];
      const off = (1 - kick) * 2.4 * c.dir + this.crash * 0.4 * c.dir;
      const rad = (1 - kick) * 0.7;
      c.group.position.set(c.basePos.x + c.tan.x * off + c.rad.x * rad, 0, c.basePos.z + c.tan.z * off + c.rad.z * rad);
      c.group.rotation.z = (1 - kick) * 0.04 * c.dir + Math.sin(t * 57 + k) * 0.045 * (1 - kick);
      c.group.rotation.x = Math.sin(t * 49 + k * 2) * 0.03 * (1 - kick);
    }
    // Freezer doors swing open and the cabinets lean.
    for (const f of o.freezers) {
      const open = cur.freezerOpen;
      f.hinge.rotation.y = -open * 1.2 * (0.85 + 0.15 * Math.sin(t * 2.1 + f.ph));
      f.group.rotation.set(open * 0.11 * f.dir, f.yaw, 0);
    }
    // Vending machines and grocery shelves sliding in from beyond the outer wall.
    for (const p of o.props) {
      const s = clamp(p.kind === 'vending' ? cur.vending : cur.shelf, 0, 1.05);
      const vis = s > 0.02 && showPortals;
      p.group.visible = vis;
      if (!vis) continue;
      const kick = p.kind === 'vending' ? this.vendKick : this.shelfKick;
      const r = p.restR + (p.anchorR - p.restR) * s + Math.sin(kick * 10) * 0.14 * kick;
      p.group.position.set(o.cx + Math.sin(p.a) * r, -2.6 * (1 - s), o.cz + Math.cos(p.a) * r);
      p.group.rotation.y = p.yaw + this.crash * 0.04 * Math.sin(t * 30);
    }
    this._updateLoose(dt, cur.tumble, inw, rnd);
    this._updateDebris(dt, hidden);
  }

  _updateLoose(dt, tumble, inward, rnd) {
    const o = this.o;
    let active = 0;
    for (const L of o.loose) if (L.active) active++;
    const maxActive = Math.round(tumble * 10);
    if (tumble > 0.05 && active < maxActive && rnd() < dt * 2.4) {
      const L = o.loose.find((x) => !x.active && x.kind !== 'cart');
      if (L) {
        L.active = true; L.obj.visible = true;
        L.a = this.carAngle + (rnd() - 0.5) * 2.2 + (rnd() < 0.4 ? Math.PI : 0);
        L.r = o.R + (rnd() - 0.5) * 14; L.y = 4 + rnd() * 5; L.vy = 1 + rnd() * 3;
        L.speed = (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.45) * (L.kind === 'chair' ? 1.3 : 0.8);
        L.sx = (rnd() - 0.5) * 5; L.sy = (rnd() - 0.5) * 4; L.sz = (rnd() - 0.5) * 5;
      }
    }
    for (const L of o.loose) {
      if (!L.active) continue;
      if (tumble <= 0.02 && inward <= 0.01) { L.active = false; L.obj.visible = false; continue; }
      const orb = 1 - 0.9 * inward;
      L.a += L.speed * dt; L.vy -= 9 * dt; L.y += L.vy * dt;
      const floorY = 1.1 * orb + 0.2;
      if (L.y < floorY) { L.y = floorY; L.vy = Math.max(2, Math.abs(L.vy) * 0.45 + 1.6); }
      const rr = L.r * orb;
      L.obj.position.set(o.cx + Math.sin(L.a) * rr, L.y * (0.35 + 0.65 * orb), o.cz + Math.cos(L.a) * rr);
      L.obj.rotation.x += L.sx * dt; L.obj.rotation.y += L.sy * dt; L.obj.rotation.z += L.sz * dt;
    }
  }

  _spawnDebris(type, fromCentre = false) {
    const o = this.o, rnd = this.rnd;
    const d = o.debris.find((x) => !x.active);
    if (!d) return;
    const a = this.carAngle + (rnd() - 0.5) * 1.3;
    const r = fromCentre ? 15 + rnd() * 55 : o.R + (rnd() - 0.5) * 16;
    const y = type === 'tile' ? o.HH - 0.5 : (type === 'carpet' ? 1.0 + rnd() * 0.8 : 5.5 + rnd() * 2.5);
    d.active = true; d.mesh.visible = true; d.life = 0;
    d.mesh.position.set(o.cx + Math.sin(a) * r, y, o.cz + Math.cos(a) * r);
    d.vx = (rnd() - 0.5) * 2.4 - Math.sin(a) * 2.2;
    d.vz = (rnd() - 0.5) * 2.4 - Math.cos(a) * 2.2;
    d.vy = type === 'carpet' ? 2.6 + rnd() * 2.2 : (rnd() - 0.3) * 1.5;
    d.sx = (rnd() - 0.5) * 3.5; d.sy = (rnd() - 0.5) * 3.5; d.sz = (rnd() - 0.5) * 3.5;
    d.mesh.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
    d.mesh.scale.setScalar(1);
  }

  _burst(n) { for (let i = 0; i < n; i++) this._spawnDebris(i % 3 === 0 ? 'tile' : (i % 3 === 1 ? 'box' : 'carpet')); }

  _updateDebris(dt, hidden) {
    for (const d of this.o.debris) {
      if (!d.active) continue;
      if (hidden) { d.active = false; d.mesh.visible = false; continue; }
      d.vy -= 14 * dt; d.life += dt;
      const p = d.mesh.position;
      p.x += d.vx * dt; p.y += d.vy * dt; p.z += d.vz * dt;
      d.mesh.rotation.x += d.sx * dt; d.mesh.rotation.y += d.sy * dt; d.mesh.rotation.z += d.sz * dt;
      if (p.y <= 0.08 || d.life > 6) { d.active = false; d.mesh.visible = false; }
    }
  }
}
