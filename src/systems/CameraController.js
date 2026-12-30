import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from './utils.js';

/**
 * Cinematic chase camera with a countdown fly-in, speed FOV, drift framing and controlled shake.
 * The camera never introduces randomness into handling; it only follows the physics state.
 */
export class CameraController {
  constructor(camera, settings) {
    this.camera = camera;
    this.settings = settings;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.fov = settings.fov || 64;
    this.roll = 0;
    // Game-feel trauma model: triggers add trauma (0..1), shake uses trauma squared so small
    // bumps stay subtle and big hits read strongly, and it decays in real time.
    this.trauma = 0;
    this.time = 0;
    this.initialized = false;
    this.tmpOffset = new THREE.Vector3();
    this.tmpLook = new THREE.Vector3();
    this.tmpStart = new THREE.Vector3();
    this.tmpF = new THREE.Vector3();
    this.tmpR = new THREE.Vector3();
  }

  setSettings(settings) { this.settings = settings; }

  addShake(amount) { this.addTrauma(amount); }

  /** Add trauma (0..1). Shake is trauma squared; the decay runs in real time, even during hit-stop. */
  addTrauma(amount) {
    const a = Number(amount) || 0;
    if (a > 0) this.trauma = Math.min(1, this.trauma + a);
  }

  snap(car) {
    this.initialized = false;
    this.roll = 0;
    this.trauma = 0;
    this.update(0.016, car, { countdown01: null });
  }

  update(dt, car, info = {}) {
    this.time += dt;
    const g = this.settings;
    const dist = clamp(Number(g.cameraDistance) || 6.6, 4.0, 10.5);
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const rx = Math.cos(car.yaw), rz = -Math.sin(car.yaw);
    const maxSpeed = Math.max(1, car.stats.topSpeed / 3.6);
    const speedRatio = clamp(Math.abs(car.speed) / maxSpeed, 0, 1);
    const speedAbs = Math.abs(car.speed);
    const lat = car.lateralSpeed || 0;

    // Chase rig: stays behind the heading, opens up with speed and leans slightly with drift.
    const chaseX = -fx * dist + rx * lat * 0.11;
    const chaseY = 1.9 + dist * 0.085;
    const chaseZ = -fz * dist + rz * lat * 0.11;
    const lookAhead = 4.4 + speedAbs * 0.075;
    const lookX = car.position.x + fx * lookAhead + rx * lat * 0.16;
    const lookY = car.position.y + 0.95;
    const lookZ = car.position.z + fz * lookAhead + rz * lat * 0.16;

    let dx = car.position.x + chaseX, dy = car.position.y + chaseY, dz = car.position.z + chaseZ;
    let lx = lookX, ly = lookY, lz = lookZ;

    const cd = info.countdown01;
    if (cd !== null && cd !== undefined) {
      const p = clamp(cd, 0, 1);
      const ease = smoothstep(0, 1, p);
      // Start on a front three-quarter hero angle, then glide into the chase rig.
      const sx = car.position.x + fx * 8.2 + rx * 6.2;
      const sy = car.position.y + 2.5;
      const sz = car.position.z + fz * 8.2 + rz * 6.2;
      dx = lerp(sx, dx, ease); dy = lerp(sy, dy, ease); dz = lerp(sz, dz, ease);
      const heroX = car.position.x + fx * 0.6, heroY = car.position.y + 0.82, heroZ = car.position.z + fz * 0.6;
      lx = lerp(heroX, lx, ease); ly = lerp(heroY, ly, ease); lz = lerp(heroZ, lz, ease);
    }

    const response = 4.2 + Math.max(0.2, g.cameraSensitivity || 1) * 2.5;
    if (!this.initialized || (cd !== null && cd !== undefined && cd <= 0.002)) {
      this.pos.set(dx, dy, dz);
      this.look.set(lx, ly, lz);
      this.fov = (g.fov || 64) + (info.countdown01 !== null && info.countdown01 !== undefined ? 0 : 3);
      this.initialized = true;
    } else {
      const k = 1 - Math.exp(-response * dt);
      this.pos.x += (dx - this.pos.x) * k;
      this.pos.y += (dy - this.pos.y) * k;
      this.pos.z += (dz - this.pos.z) * k;
      const lk = 1 - Math.exp(-(response + 1.5) * dt);
      this.look.x += (lx - this.look.x) * lk;
      this.look.y += (ly - this.look.y) * lk;
      this.look.z += (lz - this.look.z) * lk;
    }

    // info.fovBoost comes from the Music Rally show (for example the FRACTURE build in The Shattering Circle).
    // info.goKick is a short field-of-view punch on GO (fades with the GO flash).
    const targetFov = (g.fov || 64) + speedRatio * speedRatio * 9 + (info.drifting ? 1.4 : 0) + (info.fovBoost || 0) + (info.goKick || 0) * 5;
    this.fov = damp(this.fov, targetFov, 3.4, dt);

    // Controlled shake: small high-speed buzz plus trauma-based impact kicks (trauma squared).
    // dt here is real frame time, so the decay keeps running while physics is frozen by hit-stop.
    const shakeSetting = clamp(Number(g.cameraShake) || 0, 0, 1);
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const kick = this.trauma * this.trauma;
    const baseShake = shakeSetting * (0.005 + speedRatio * speedRatio * 0.022 + (info.offRoad ? 0.016 : 0));
    const collisionShake = kick * 0.3 * (0.35 + shakeSetting * 0.65);
    const amp = Math.min(0.26, baseShake + collisionShake);
    const t = this.time;
    const sx = (Math.sin(t * 57.3) + Math.sin(t * 33.1 + 1.2)) * 0.5 * amp;
    const sy = Math.sin(t * 46.7 + 0.4) * 0.65 * amp;

    this.camera.position.set(this.pos.x + rx * sx, this.pos.y + sy, this.pos.z + rz * sx);
    this.camera.lookAt(this.look.x, this.look.y, this.look.z);
    // Story cutscene: blend the regular chase rig back in from a scripted pose (camOverride).
    const ov = info.camOverride;
    if (ov) {
      const b = clamp(ov.blend, 0, 1);
      const px = lerp(ov.pos.x, this.pos.x + rx * sx, b);
      // ov.lift arcs the path up and over the car (crane move) instead of straight through it.
      const py = lerp(ov.pos.y, this.pos.y + sy, b) + (ov.lift || 0) * Math.sin(Math.PI * b);
      const pz = lerp(ov.pos.z, this.pos.z + rz * sx, b);
      const lx2 = lerp(ov.look.x, this.look.x, b);
      const ly2 = lerp(ov.look.y, this.look.y, b);
      const lz2 = lerp(ov.look.z, this.look.z, b);
      this.camera.position.set(px, py, pz);
      this.camera.lookAt(lx2, ly2, lz2);
      this.fov = lerp(ov.fov, this.fov, b);
    }
    // Physics steer is positive for a left turn, so the camera banks into the corner.
    const targetRoll = (car.steer || 0) * 0.022 * (info.drifting ? 1.45 : 0.4) + clamp(lat * 0.0032, -0.032, 0.032);
    this.roll = damp(this.roll, targetRoll, 4.5, dt);
    this.camera.rotateZ(this.roll);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }
}
