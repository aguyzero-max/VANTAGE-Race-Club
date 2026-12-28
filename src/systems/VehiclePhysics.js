import { clamp, damp, sign } from './utils.js';

const KMH = 1 / 3.6;

/**
 * Arcade vehicle model with real momentum.
 * Forward/lateral speed are kept in car-local space. Tyre grip pulls lateral speed back
 * toward zero; a handbrake breaks rear grip so the car rotates and slides.
 */
export class VehiclePhysics {
  constructor(stats) {
    this.stats = stats;
    this.position = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.speed = 0;          // m/s along forward
    this.lateralSpeed = 0;   // m/s along right
    this.yawRate = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.driftActive = false;
    this.driftTime = 0;
    this.driftDirection = 0;
    this.offRoad = false;
    this.airborne = false;
    this.slipAngle = 0;
    this.lastCollision = 0;
  }

  reset(position, yaw) {
    this.position = { x: position.x, y: position.y, z: position.z };
    this.yaw = yaw;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.driftActive = false;
    this.driftTime = 0;
    this.driftDirection = 0;
    this.offRoad = false;
    this.slipAngle = 0;
  }

  get speedKmh() { return Math.abs(this.speed) * 3.6; }
  get forwardX() { return Math.sin(this.yaw); }
  get forwardZ() { return Math.cos(this.yaw); }
  get rightX() { return Math.cos(this.yaw); }
  get rightZ() { return -Math.sin(this.yaw); }
  get velocityX() { return this.forwardX * this.speed + this.rightX * this.lateralSpeed; }
  get velocityZ() { return this.forwardZ * this.speed + this.rightZ * this.lateralSpeed; }

  /** Gear number for HUD / audio. EV-style single-gear vehicles stay in gear 1. */
  get gear() {
    const gears = Math.max(1, Math.round(this.stats.gears || 6));
    if (gears === 1) return 1;
    const ratio = clamp(Math.abs(this.speed) / (this.stats.topSpeed * KMH), 0, 1);
    // Short first gears, long top gears.
    const curve = Math.pow(ratio, 0.72);
    return clamp(1 + Math.floor(curve * gears), 1, gears);
  }

  get rpmNormalized() {
    const gears = Math.max(1, Math.round(this.stats.gears || 6));
    const ratio = clamp(Math.abs(this.speed) / (this.stats.topSpeed * KMH), 0, 1);
    if (gears === 1) return clamp(0.2 + ratio * 0.78, 0, 1);
    const gearSpan = 1 / gears;
    const within = (ratio - (this.gear - 1) * ratioSpanAdjusted(gears)) / ratioSpanAdjusted(gears);
    return clamp(0.22 + within * 0.72 + (this.throttle > 0.1 ? 0.05 : 0), 0, 1);
  }

  /**
   * Advance physics by a fixed timestep.
   * @param {number} dt seconds (use a fixed step, e.g. 1/120)
   * @param {{throttle:number,brake:number,steer:number,handbrake:boolean}} input
   * @param {{offRoad?:boolean}} surface
   * @returns {{drifting:boolean, startedDrift:boolean, endedDrift:boolean, driftScoreRate:number}}
   */
  step(dt, input = {}, surface = {}) {
    const s = this.stats;
    const throttle = clamp(input.throttle || 0, 0, 1);
    const brake = clamp(input.brake || 0, 0, 1);
    const steerInput = clamp(input.steer || 0, -1, 1);
    const handbrake = !!input.handbrake;
    const offRoad = !!surface.offRoad;
    this.offRoad = offRoad;
    this.throttle = throttle;
    this.brake = brake;
    this.handbrake = handbrake;

    const maxSpeed = s.topSpeed * KMH;
    const speedAbs = Math.abs(this.speed);
    const speedRatio = clamp(speedAbs / maxSpeed, 0, 1);
    const wasDrifting = this.driftActive;

    // --- Steering: speed-sensitive lock with smooth response -------------------------------
    const lock = (0.58 - 0.34 * Math.pow(speedRatio, 0.72)) * s.steeringSensitivity;
    const targetSteer = steerInput * lock;
    this.steer = damp(this.steer, targetSteer, s.steeringResponse, dt);

    // --- Longitudinal forces ---------------------------------------------------------------
    if (brake > 0.02 && this.speed > 0.4) {
      // Braking while moving forward.
      this.speed -= s.braking * brake * dt;
      if (this.speed < 0.4) this.speed = 0;
    } else if (throttle > 0.02 && this.speed < -0.4) {
      // Throttle while reversing acts as a brake first.
      this.speed += s.braking * 0.75 * throttle * dt;
      if (this.speed > 0) this.speed = 0;
    } else if (brake > 0.02) {
      // Reverse gear.
      const reverseMax = 14 * KMH;
      const reverseRatio = clamp(Math.abs(this.speed) / 14, 0, 1);
      const reverseAccel = s.accel * 0.5 * brake * (1 - Math.pow(reverseRatio, 2.2));
      this.speed = Math.max(-reverseMax, this.speed - reverseAccel * dt);
    } else if (throttle > 0.02) {
      // Forward drive. Power tapers toward top speed; off-road surface limits traction.
      const engineAccel = s.accel * throttle * (1 - Math.pow(speedRatio, 3.0));
      this.speed += engineAccel * dt;
      if (this.speed > maxSpeed * 1.015) this.speed = damp(this.speed, maxSpeed, 2.0, dt);
    }

    // Handbrake slows the car gently but mostly removes rear grip.
    if (handbrake) {
      const decel = s.braking * 0.16;
      if (this.speed > 0) this.speed = Math.max(0, this.speed - decel * dt);
      else this.speed = Math.min(0, this.speed + decel * dt);
    }

    // Drag + rolling resistance. Off-road shoulders add heavy drag.
    const dragDecel = s.drag * (0.35 + 0.0009 * this.speed * this.speed);
    if (this.speed !== 0) {
      const decel = (dragDecel + (offRoad ? 3.2 + Math.abs(this.speed) * 0.055 : 0)) * dt;
      if (Math.abs(this.speed) <= decel) this.speed = 0;
      else this.speed -= sign(this.speed) * decel;
    }

    // --- Drift state ------------------------------------------------------------------------
    const movingEnough = speedAbs > 9.5;
    const wantsDrift = handbrake && speedAbs > 10.5 && Math.abs(steerInput) > 0.06;
    if (wantsDrift && !this.driftActive) {
      this.driftActive = true;
      this.driftTime = 0;
      this.driftDirection = sign(steerInput);
      // Initial rotation kick makes handbrake turns feel immediate.
      this.yawRate += this.driftDirection * s.driftInit * 0.55;
    }
    if (this.driftActive) {
      if (!movingEnough || this.speed <= 0) {
        this.driftActive = false;
      } else if (!handbrake && Math.abs(this.lateralSpeed) < 1.2 && Math.abs(steerInput) < 0.12) {
        this.driftActive = false;
      } else if (this.driftTime > 0.55 && Math.abs(this.lateralSpeed) < 0.35) {
        this.driftActive = false;
      }
      if (this.driftActive) this.driftTime += dt;
      else this.driftTime = 0;
    }

    // --- Yaw / rotation ---------------------------------------------------------------------
    const forwardSign = this.speed >= 0 ? 1 : -1;
    const lowSpeedEnable = clamp(speedAbs / 5.5, 0, 1);
    const rawGrip = offRoad ? s.grip * 0.7 : s.grip;
    const downforceGrip = 1 + s.downforce * 0.055 * speedRatio;
    const baseTurn = (1.98 / (1 + speedAbs * 0.036)) * s.steeringSensitivity * forwardSign;
    let turnMultiplier = 1;
    if (this.driftActive) {
      // A held drift rotates a little less at extreme angle so it can be caught.
      const settle = 1 - 0.18 * clamp(Math.abs(this.lateralSpeed) / (speedAbs * 0.55 + 0.1), 0, 1);
      turnMultiplier = s.driftStrength * (1.08 + 0.10 * clamp(this.driftTime, 0, 2)) * settle;
    }
    const targetYawRate = this.steer * lowSpeedEnable * baseTurn * turnMultiplier * clamp(downforceGrip, 0.85, 1.16);
    const yawResponse = this.driftActive ? 5.8 + s.driftStrength * 0.8 : s.steeringResponse;
    this.yawRate = damp(this.yawRate, targetYawRate, yawResponse, dt);
    // Natural yaw damping at very low speed prevents spinning in place.
    if (speedAbs < 2.5) this.yawRate *= Math.exp(-4 * dt);
    this.yaw += this.yawRate * dt;

    // --- Lateral slip -----------------------------------------------------------------------
    let lateralGrip = this.driftActive ? s.driftGrip : rawGrip * downforceGrip;
    if (this.driftActive) {
      // Countersteering and releasing the handbrake help the car hook up and recover.
      const counter = steerInput * this.lateralSpeed < 0;
      if (counter) lateralGrip += 1.4 * Math.abs(steerInput);
      if (!handbrake) lateralGrip += 0.55;
    }
    lateralGrip = Math.max(0.55, lateralGrip);
    const slipGain = this.driftActive ? 0.30 : 0.075;
    this.lateralSpeed += -this.yawRate * Math.abs(this.speed) * slipGain * dt;
    this.lateralSpeed *= Math.exp(-lateralGrip * dt);
    const maxSlip = speedAbs * 0.58;
    this.lateralSpeed = clamp(this.lateralSpeed, -maxSlip, maxSlip);
    // When nearly stopped, bleed lateral speed quickly.
    if (speedAbs < 1.5) this.lateralSpeed *= Math.exp(-6 * dt);

    this.slipAngle = speedAbs > 1 ? Math.atan2(this.lateralSpeed, Math.abs(this.speed)) : 0;

    // --- Integrate position -----------------------------------------------------------------
    this.position.x += this.velocityX * dt;
    this.position.z += this.velocityZ * dt;

    // --- Drift scoring rate (points per second). Uses physics values, not frame count. -------
    const latKmh = Math.abs(this.lateralSpeed) * 3.6;
    const angleFactor = this.driftActive ? clamp(Math.abs(this.lateralSpeed) / (speedAbs * 0.12 + 0.5), 0.15, 1.35) : 0;
    const combo = 1 + 0.5 * clamp(this.driftTime / 5, 0, 1);
    const driftScoreRate = this.driftActive
      ? latKmh * (speedAbs * 3.6) * 0.034 * s.driftStrength * angleFactor * combo
      : 0;

    return {
      drifting: this.driftActive,
      startedDrift: !wasDrifting && this.driftActive,
      endedDrift: wasDrifting && !this.driftActive,
      driftScoreRate
    };
  }
}

function ratioSpanAdjusted(gears) {
  // Lower gears span less of the speed range than top gears.
  return 1 / (gears * 0.82 + 0.18);
}
