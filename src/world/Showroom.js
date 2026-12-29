import * as THREE from 'three';
import { addCarMesh } from './VehicleMesh.js';
import { createVehicleMesh } from './VehicleMesh.js';
import { seededRandom } from '../systems/utils.js';

function makeBillboardTexture(lines, accent) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 1024, 512);
  ctx.fillStyle = 'rgba(4,8,13,.9)';
  ctx.fillRect(0, 0, 1024, 512);
  // Frame lines.
  ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.globalAlpha = 0.65;
  ctx.strokeRect(22, 22, 980, 468);
  ctx.globalAlpha = 1;
  ctx.fillStyle = accent; ctx.fillRect(48, 58, 90, 8);
  ctx.fillRect(886, 58, 90, 8);
  ctx.textBaseline = 'alphabetic';
  for (const line of lines) {
    ctx.font = `${line.weight || 700} ${line.size || 64}px "Arial Narrow", "Arial", sans-serif`;
    ctx.fillStyle = line.color || '#f2f6fa';
    ctx.textAlign = line.align || 'left';
    if (line.spacing) ctx.letterSpacing = line.spacing;
    ctx.fillText(line.text, line.x ?? 54, line.y ?? 140);
  }
  ctx.letterSpacing = '0px';
  // Small decorative ticks.
  ctx.fillStyle = accent; ctx.globalAlpha = 0.5;
  for (let i = 0; i < 24; i++) ctx.fillRect(54 + i * 39, 452, i % 4 === 0 ? 22 : 9, 3);
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFloorText() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 1024, 1024);
  ctx.save();
  ctx.translate(512, 512);
  ctx.strokeStyle = 'rgba(130,175,220,.45)'; ctx.lineWidth = 2;
  for (const r of [230, 300, 370]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 370, Math.sin(a) * 370); ctx.lineTo(Math.cos(a) * 398, Math.sin(a) * 398); ctx.stroke();
  }
  ctx.font = '900 178px "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(150,190,235,.28)';
  ctx.fillText('VANTAGE', 0, 36);
  ctx.font = '600 36px Arial, sans-serif'; ctx.fillStyle = 'rgba(120,190,255,.55)'; ctx.letterSpacing = '14px';
  ctx.fillText('RACE CLUB', 6, 96);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Main-menu b-roll: each shot holds for `dur` seconds, then the camera cuts to the next one.
 *   az     camera angle around the stage (0 = straight in front of a car with yaw 0)
 *   yaw    car turntable angle for the shot
 *   r, h   camera distance and height; fov = lens
 *   look   height of the look-at point; fwd = look-at offset along the car's nose
 *   shift  how far the car sits right of centre, as a share of half the screen width
 *   sweep  sideways camera arc over the shot; push = dolly distance; rise = crane move
 *   spin   slow turntable turn (rad/s) while the shot holds
 */
export const MENU_SHOTS = [
  { az: 0.62,  yaw: 0.16,  r: 9.1, h: 2.70, fov: 37, look: 0.96, fwd: 0.0,  shift: 0.42, sweep: 0.22,  push: -1.0,  rise: 0.12,  spin: 0.05, dur: 7.5 },
  { az: 1.02,  yaw: -0.50, r: 7.2, h: 1.10, fov: 33, look: 0.86, fwd: -0.2, shift: 0.46, sweep: -0.16, push: -0.5,  rise: 0.0,   spin: 0.04, dur: 6.2 },
  { az: 0.95,  yaw: -1.45, r: 6.6, h: 1.55, fov: 34, look: 0.92, fwd: -0.3, shift: 0.44, sweep: 0.18,  push: -0.6,  rise: 0.10,  spin: 0.03, dur: 6.8 },
  { az: 1.12,  yaw: 0.36,  r: 5.0, h: 0.78, fov: 33, look: 0.68, fwd: 0.85, shift: 0.36, sweep: 0.14,  push: -0.35, rise: 0.05,  spin: 0.0,  dur: 6.0 },
  { az: -0.62, yaw: -0.30, r: 8.2, h: 4.30, fov: 36, look: 0.82, fwd: 0.0,  shift: 0.42, sweep: -0.22, push: -0.9,  rise: -0.2,  spin: 0.04, dur: 7.0 },
  { az: -0.10, yaw: -0.02, r: 6.4, h: 0.72, fov: 31, look: 0.80, fwd: 0.6,  shift: 0.38, sweep: 0.10,  push: -0.4,  rise: 0.16,  spin: 0.0,  dur: 6.5 }
];

/**
 * Story-cutscene b-roll: a very dark room where only the car's silhouette reads. Each shot
 * drifts very slowly around the stationary car (text overlays the centre, so shift stays 0).
 */
export const CUTSCENE_SHOTS = [
  { az: 0.55,  yaw: 0.35,  r: 8.8, h: 1.15, fov: 34, look: 0.82, fwd: 0.2,  shift: 0, sweep: 0.34,  push: -1.0, rise: 0.06,  spin: 0.035, dur: 6.4 },
  { az: 1.45,  yaw: -0.40, r: 7.4, h: 0.72, fov: 32, look: 0.72, fwd: 0.4,  shift: 0, sweep: -0.30, push: -0.5, rise: 0.08,  spin: 0.030, dur: 5.8 },
  { az: -0.35, yaw: 0.90,  r: 9.2, h: 2.25, fov: 35, look: 0.88, fwd: 0.0,  shift: 0, sweep: 0.26,  push: -0.8, rise: -0.18, spin: 0.028, dur: 6.6 },
  { az: 2.35,  yaw: -1.20, r: 6.8, h: 0.90, fov: 31, look: 0.80, fwd: -0.3, shift: 0, sweep: -0.24, push: -0.4, rise: 0.06,  spin: 0.020, dur: 5.6 }
];

/**
 * Animated 3D showroom used behind the main menu and garage.
 * The car sits on a turntable; camera orbit, moving spots, holo rings, screens and particles
 * keep the scene alive without pulling attention away from the UI. The main menu cuts
 * between b-roll shots of the car; the garage keeps the manual orbit.
 */
export class Showroom {
  constructor({ mode = 'menu' } = {}) {
    this.mode = mode;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060a);
    this.scene.fog = new THREE.FogExp2(0x04060a, 0.022);
    this.camera = new THREE.PerspectiveCamera(37, 16 / 9, 0.1, 220);
    this.camera.position.set(5.2, 2.8, 7.5);

    this.time = 0;
    this.orbit = 0.62;
    this.orbitTarget = 0.62;
    this.lastManual = -10;
    this.swapT = 1;
    this.turntable = 0.4;
    this.accent = '#38b6ff';
    this.vehicleView = null;
    this.carRoot = new THREE.Group();
    this.carRoot.position.y = 0.24;
    this.scene.add(this.carRoot);
    this.carMesh = null;
    this._shotIndex = 0;
    this._shotT = 0;
    this._dark = 0;

    this.accentMaterials = [];
    this.blueMaterials = [];
    this.billboardTextures = [];
    this.particles = null;

    this._buildArchitecture();
    this._buildLighting();
    this._buildFloor();
    this._buildDisplays();
    this._buildParticles();

    // Start with a default look until a vehicle arrives.
    this._applyAccent('#38b6ff');
  }

  _buildFloor() {
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(46, 80),
      new THREE.MeshStandardMaterial({ color: 0x070a0e, metalness: 0.9, roughness: 0.17, envMapIntensity: 1.55 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const stage = new THREE.Mesh(
      new THREE.CylinderGeometry(4.7, 5.0, 0.24, 72),
      new THREE.MeshStandardMaterial({ color: 0x0d1118, metalness: 0.88, roughness: 0.2, envMapIntensity: 1.5 })
    );
    stage.position.y = 0.12;
    stage.receiveShadow = true;
    this.scene.add(stage);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38b6ff, toneMapped: false });
    this.accentMaterials.push({ mat: ringMat, base: 1.0 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.82, 0.032, 8, 160), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.255;
    this.scene.add(ring);
    this.stageRing = ring;

    const outerMat = new THREE.MeshBasicMaterial({ color: 0x1d5c9a, transparent: true, opacity: 0.55, toneMapped: false });
    this.blueMaterials.push({ mat: outerMat, base: 0.55 });
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(7.1, 0.018, 6, 160), outerMat);
    ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.025;
    this.scene.add(ring2);
    this.outerRing = ring2;

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 13),
      new THREE.MeshBasicMaterial({ map: makeFloorText(), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.016, -0.6);
    glow.renderOrder = 1;
    this.floorGlow = glow;
    this.scene.add(glow);
  }

  _buildArchitecture() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x090c12, metalness: 0.7, roughness: 0.42, envMapIntensity: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: 0.6, roughness: 0.35 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1b222c, metalness: 0.92, roughness: 0.25, envMapIntensity: 1.1 });

    // Rear wall and side walls.
    addCarMesh(this.scene, new THREE.BoxGeometry(64, 22, 0.5), wallMat, [0, 10.5, -18]);
    addCarMesh(this.scene, new THREE.BoxGeometry(0.5, 22, 38), wallMat, [-24, 10.5, -1]);
    addCarMesh(this.scene, new THREE.BoxGeometry(0.5, 22, 38), wallMat, [24, 10.5, -1]);

    // Roofline trusses.
    for (const z of [-13, -7, -1, 5]) {
      addCarMesh(this.scene, new THREE.BoxGeometry(44, 0.28, 0.28), steelMat, [0, 12.5, z]);
      for (let x = -20; x <= 20; x += 2.5) {
        addCarMesh(this.scene, new THREE.BoxGeometry(0.08, 0.5, 0.08), steelMat, [x, 12.25, z]);
      }
    }
    for (const x of [-10, -5, 0, 5, 10]) {
      addCarMesh(this.scene, new THREE.BoxGeometry(0.24, 0.24, 25), steelMat, [x, 12.75, -5]);
    }

    // Vertical back-wall fins with light strips. Alternate blue and accent.
    for (let i = -6; i <= 6; i++) {
      const x = i * 3.0;
      addCarMesh(this.scene, new THREE.BoxGeometry(0.55, 17, 0.55), steelMat, [x, 8.5, -17.5]);
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x2c7ef0 : 0x38b6ff, transparent: true, opacity: 0.85, toneMapped: false });
      if (i % 2 === 0) this.blueMaterials.push({ mat, base: 0.75 });
      else this.accentMaterials.push({ mat, base: 0.7 });
      addCarMesh(this.scene, new THREE.BoxGeometry(0.085, 14.5, 0.045), mat, [x, 8.2, -17.16]);
    }

    // Side colonnades.
    for (const sx of [-1, 1]) {
      for (const z of [-11, -5, 1, 7]) {
        addCarMesh(this.scene, new THREE.BoxGeometry(0.7, 15, 0.7), steelMat, [sx * 15.5, 7.5, z]);
        const mat = new THREE.MeshBasicMaterial({ color: 0x2b6fd0, transparent: true, opacity: 0.65, toneMapped: false });
        this.blueMaterials.push({ mat, base: 0.55 });
        addCarMesh(this.scene, new THREE.BoxGeometry(0.06, 11, 0.06), mat, [sx * 15.1, 7.2, z]);
      }
      // High horizon walkway.
      addCarMesh(this.scene, new THREE.BoxGeometry(0.85, 0.38, 34), darkMat, [sx * 13.5, 9.0, -2]);
      addCarMesh(this.scene, new THREE.BoxGeometry(0.08, 0.08, 34), steelMat, [sx * 13.0, 10.1, -2]);
    }

    // Overhead gantry rail for moving lights.
    addCarMesh(this.scene, new THREE.BoxGeometry(24, 0.22, 0.22), steelMat, [0, 10.6, 0.5]);
    addCarMesh(this.scene, new THREE.BoxGeometry(24, 0.1, 0.1), steelMat, [0, 10.0, 0.5]);
  }

  _buildLighting() {
    this.hemiLight = new THREE.HemisphereLight(0x94b6ff, 0x040507, 0.55);
    this.ambientLight = new THREE.AmbientLight(0x26364d, 0.55);
    this.scene.add(this.hemiLight);
    this.scene.add(this.ambientLight);

    const key = new THREE.SpotLight(0xffffff, 1100, 42, 0.52, 0.65, 2);
    key.position.set(5.5, 10.5, 6.2);
    key.target.position.set(0, 0.8, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0008;
    key.shadow.camera.near = 2; key.shadow.camera.far = 30;
    this.scene.add(key, key.target);
    this.keyLight = key;

    this.fillLight = new THREE.SpotLight(0x38b6ff, 700, 36, 0.6, 0.7, 2);
    this.fillLight.position.set(-7, 6, 4.5);
    this.fillLight.target.position.set(0, 0.8, 0);
    this.scene.add(this.fillLight, this.fillLight.target);

    this.rimLight = new THREE.SpotLight(0x4a7cff, 850, 38, 0.55, 0.65, 2);
    this.rimLight.position.set(0, 8.5, -8);
    this.rimLight.target.position.set(0, 0.9, 0.5);
    this.scene.add(this.rimLight, this.rimLight.target);

    this.travelLight = new THREE.SpotLight(0xbfe6ff, 360, 30, 0.32, 0.8, 2);
    this.travelLight.position.set(0, 9.8, 0.5);
    this.travelLight.target.position.set(0, 0.4, 0);
    this.scene.add(this.travelLight, this.travelLight.target);

    const front = new THREE.DirectionalLight(0xdfeaff, 1.25);
    front.position.set(3, 5, 9);
    this.scene.add(front);
    this.frontLight = front;
  }

  _buildDisplays() {
    // Floating side screens angled toward the viewer.
    const leftTex = makeBillboardTexture([
      { text: 'VANTAGE', x: 54, y: 190, size: 148, weight: 900 },
      { text: 'RACE CLUB // PERFORMANCE DIVISION', x: 58, y: 250, size: 34, weight: 600, color: '#9fb4ca' },
      { text: '3D SHOWROOM', x: 58, y: 372, size: 62, weight: 800 },
      { text: 'LIVE', x: 58, y: 426, size: 24, weight: 600, color: '#5b7c99' }
    ], '#39c6ff');
    const rightTex = makeBillboardTexture([
      { text: 'SELECTED MACHINE', x: 54, y: 112, size: 32, weight: 600, color: '#9fb4ca' },
      { text: 'VANTAGE', x: 54, y: 230, size: 110, weight: 900 },
      { text: 'READY TO RUN', x: 54, y: 310, size: 46, weight: 700 },
      { text: 'VPI // --', x: 54, y: 410, size: 58, weight: 800 }
    ], '#39c6ff');
    this.billboardTextures = [leftTex, rightTex];
    this.leftBillboardTex = leftTex;
    this.rightBillboardTex = rightTex;

    this._setBillboard(0, leftTex);
    this.leftScreen = this._setBillboard(0, leftTex, [-9.4, 5.3, -9.5], [0, 0.46, 0]);
    this.rightScreen = this._setBillboard(1, rightTex, [9.4, 5.3, -9.5], [0, -0.46, 0]);
    for (const s of [this.leftScreen, this.rightScreen]) {
      addCarMesh(this.scene, new THREE.BoxGeometry(7.15, 3.65, 0.16), new THREE.MeshStandardMaterial({ color: 0x05080c, metalness: 0.8, roughness: 0.3 }), [s.position.x, s.position.y, s.position.z - 0.1], [0, s.rotation.y, 0]);
    }

    // Narrow vertical ticker on each side.
    this.tickerMats = [];
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: sx < 0 ? 0x38b6ff : 0x4d7dff, transparent: true, opacity: 0.4 + (i % 3) * 0.16, toneMapped: false });
        this.blueMaterials.push({ mat, base: 0.4 + (i % 3) * 0.16 });
        addCarMesh(this.scene, new THREE.BoxGeometry(0.08, 0.55, 0.05), mat, [sx * 5.6, 1.7 + i * 0.72, -13.2]);
        this.tickerMats.push(mat);
      }
    }

    // Hologram rings around the car.
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38b6ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.accentMaterials.push({ mat: ringMat, base: 0.5 });
    this.holoRing = addCarMesh(this.scene, new THREE.TorusGeometry(3.35, 0.016, 6, 140), ringMat, [0, 1.55, 0], [Math.PI / 2, 0, 0]);
    this.holoRing2 = addCarMesh(this.scene, new THREE.TorusGeometry(3.8, 0.012, 6, 140), ringMat, [0, 1.9, 0], [Math.PI / 2.45, 0.25, 0]);
  }

  _setBillboard(index, texture, pos, rot) {
    if (!pos) return null;
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.35), mat);
    plane.position.set(...pos);
    plane.rotation.set(...rot);
    this.scene.add(plane);
    return plane;
  }

  _buildParticles() {
    const rand = seededRandom(4242);
    const count = 150;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 24;
      positions[i * 3 + 1] = 0.3 + rand() * 8.5;
      positions[i * 3 + 2] = -10 + rand() * 20;
      speeds[i] = 0.08 + rand() * 0.24;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0x8fd4ff, size: 0.038, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.particles = new THREE.Points(geo, mat);
    this.particleSpeeds = speeds;
    this.scene.add(this.particles);
  }

  _applyAccent(hex) {
    this.accent = hex;
    for (const item of this.accentMaterials) item.mat.color.set(hex);
    this.fillLight.color.set(hex);
    this.turntable = this.turntable;
  }

  _updateBillboards() {
    const v = this.vehicleView;
    if (!v) return;
    const accent = v.classInfo?.accent || this.accent;
    const left = makeBillboardTexture([
      { text: 'VANTAGE', x: 54, y: 190, size: 148, weight: 900 },
      { text: 'RACE CLUB // PERFORMANCE DIVISION', x: 58, y: 250, size: 34, weight: 600, color: '#9fb4ca' },
      { text: '3D SHOWROOM', x: 58, y: 372, size: 62, weight: 800 },
      { text: `${String(v.classInfo?.index || 1).padStart(2, '0')} // ${v.classInfo?.name?.toUpperCase() || ''} CLASS`, x: 58, y: 428, size: 28, weight: 600, color: '#6e8ca8' }
    ], '#39c6ff');
    const right = makeBillboardTexture([
      { text: 'SELECTED MACHINE', x: 54, y: 112, size: 32, weight: 600, color: '#9fb4ca' },
      { text: v.name.toUpperCase(), x: 54, y: 228, size: v.name.length > 14 ? 82 : 108, weight: 900 },
      { text: `VPI ${v.vpi}  //  TIER ${v.tier.id}`, x: 54, y: 312, size: 48, weight: 800, color: accent },
      { text: `VXP LV ${v.xpInfo.level} — ${v.xpInfo.name.toUpperCase()}`, x: 54, y: 408, size: 32, weight: 700, color: '#d4e1ed' }
    ], accent);
    for (const tex of this.billboardTextures) tex.dispose();
    this.billboardTextures = [left, right];
    this.leftScreen.material.map = left; this.leftScreen.material.needsUpdate = true;
    this.rightScreen.material.map = right; this.rightScreen.material.needsUpdate = true;
  }

  setMode(mode) {
    this.mode = mode;
    this.lastManual = this.time - 10; // resume gentle auto orbit
    if (mode === 'menu') {
      // Every visit to the main menu (and every car swap) opens on the first b-roll shot.
      this._shotIndex = 0;
      this._shotT = 0;
      this.turntable = MENU_SHOTS[0].yaw;
    } else if (mode === 'cutscene') {
      // Story cutscene: start the slow dark-room b-roll from its first shot.
      this._shotIndex = 0;
      this._shotT = 0;
      this.turntable = CUTSCENE_SHOTS[0].yaw;
    }
  }

  setVehicle(view) {
    if (!view) return;
    const needsNew = !this.vehicleView || this.vehicleView.id !== view.id || this.vehicleView.paintId !== view.paintId;
    this.vehicleView = view;
    this._applyAccent(view.classInfo?.accent || '#38b6ff');
    if (needsNew) {
      if (this.carMesh) {
        this.carRoot.remove(this.carMesh);
        this.carMesh.traverse((o) => { if (o.isMesh) { o.geometry?.dispose?.(); } });
      }
      this.carMesh = createVehicleMesh(view);
      this.carRoot.add(this.carMesh);
      this.swapT = 0;
    }
    this._updateBillboards();
  }

  dragOrbit(deltaX) {
    this.orbitTarget -= deltaX * 0.006;
    this.lastManual = this.time;
  }

  getCamera() { return this.camera; }

  update(dt, orbitInput = 0) {
    this.time += dt;
    const t = this.time;
    const menu = this.mode === 'menu';
    const cutscene = this.mode === 'cutscene';

    // Turntable + a small spin kick when the vehicle changes.
    this.swapT = Math.min(1, this.swapT + dt * 2.2);
    const swapSpin = (1 - this.swapT) * 5.5;
    let shot = null;
    if (menu) {
      // Main-menu b-roll: hold the current shot, then cut to the next one. Each shot sets
      // the car pose on the turntable and a slow turn while it holds.
      this._shotT += dt;
      shot = MENU_SHOTS[this._shotIndex];
      if (this._shotT >= shot.dur) {
        this._shotT -= shot.dur;
        this._shotIndex = (this._shotIndex + 1) % MENU_SHOTS.length;
        shot = MENU_SHOTS[this._shotIndex];
        this.turntable = shot.yaw;
      }
    } else if (cutscene) {
      // Story cutscene: slow b-roll shots of the car in a very dark room.
      this._shotT += dt;
      shot = CUTSCENE_SHOTS[this._shotIndex];
      if (this._shotT >= shot.dur) {
        this._shotT -= shot.dur;
        this._shotIndex = (this._shotIndex + 1) % CUTSCENE_SHOTS.length;
        shot = CUTSCENE_SHOTS[this._shotIndex];
        this.turntable = shot.yaw;
      }
    } else {
      if (Math.abs(orbitInput) > 0.04) {
        this.orbitTarget += orbitInput * dt * 1.45;
        this.lastManual = t;
      } else if (t - this.lastManual > 3.2) {
        this.orbitTarget += dt * 0.05;
      }
      this.orbit += (this.orbitTarget - this.orbit) * (1 - Math.exp(-4.5 * dt));
    }
    const spinSpeed = shot ? shot.spin : (this.carouselPause ? 0.0 : (this.carouselBoost ? 0.34 : 0.2));
    this.turntable += (spinSpeed + (shot ? 0 : swapSpin)) * dt;
    if (this.carRoot) {
      this.carRoot.rotation.y = this.turntable;
      // The menu shows each shot fully framed; the garage keeps the swell on a car swap.
      const scale = menu ? 1 : 0.94 + 0.06 * (1 - Math.pow(1 - this.swapT, 3));
      this.carRoot.scale.setScalar(scale);
    }

    // Camera: the menu plays b-roll shots that keep the car right of centre; the garage
    // orbits around a centred car between the panels.
    if (shot) {
      const u = Math.min(1, this._shotT / shot.dur);
      const aspect = this.camera.aspect || 16 / 9;
      // Narrow (portrait) screens step back and soften close-ups so the car stays in frame.
      const fit = 1 + 0.5 * Math.max(0, 1.2 - aspect);
      const az = shot.az + shot.sweep * u + Math.sin(t * 0.23) * 0.012;
      const radius = (shot.r + shot.push * u) * fit;
      const height = (shot.h + shot.rise * u + Math.sin(t * 0.31) * 0.035) * (1 + 0.12 * (fit - 1));
      if (this.camera.fov !== shot.fov) {
        this.camera.fov = shot.fov;
        this.camera.updateProjectionMatrix();
      }
      // Look part-way along the nose for close-ups, then slide the look-at point left in
      // camera space so the car sits right of centre behind the menu on any screen shape.
      const fwd = (shot.fwd || 0) * Math.min(1, aspect / 1.5);
      const halfH = Math.atan(Math.tan((shot.fov * Math.PI) / 360) * aspect);
      const shift = radius * Math.tan(halfH) * shot.shift;
      const targetX = Math.sin(shot.yaw) * fwd - Math.cos(az) * shift;
      const targetZ = Math.cos(shot.yaw) * fwd + Math.sin(az) * shift;
      this.camera.position.set(Math.sin(az) * radius, height, Math.cos(az) * radius);
      this.camera.lookAt(targetX, shot.look, targetZ);
    } else {
      const radius = 8.1;
      const height = 2.45 + Math.sin(t * 0.22) * 0.22;
      if (this.camera.fov !== 37) {
        this.camera.fov = 37;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(Math.sin(this.orbit) * radius, height, Math.cos(this.orbit) * radius);
      this.camera.lookAt(0.25, 0.82, 0.0);
    }

    // Moving spotlight carriage.
    const travel = Math.sin(t * 0.34) * 7.5;
    this.travelLight.position.x = travel;
    this.travelLight.position.z = 2.5 + Math.cos(t * 0.23) * 2.2;
    this.travelLight.target.position.set(travel * 0.25, 0.5, 0);
    this.travelLight.intensity = 280 + Math.sin(t * 0.9) * 70;
    this.keyLight.intensity = 1040 + Math.sin(t * 0.7) * 80;
    this.rimLight.intensity = 800 + Math.sin(t * 0.55 + 1.3) * 110;

    // Rings and ticker motion.
    this.holoRing.rotation.z = t * 0.18;
    this.holoRing.position.y = 1.55 + Math.sin(t * 0.65) * 0.08;
    this.holoRing2.rotation.z = -t * 0.11;
    this.holoRing2.rotation.x = Math.PI / 2.45 + Math.sin(t * 0.4) * 0.08;
    this.stageRing.material.color.set(this.accent);
    const pulse = 0.86 + Math.sin(t * 1.3) * 0.1;
    for (const item of this.accentMaterials) item.mat.opacity = Math.min(1, (item.base || 0.8) * (item.mat === this.stageRing.material ? pulse : 1));
    this.tickerMats?.forEach((mat, i) => {
      mat.opacity = 0.28 + 0.34 * (0.5 + 0.5 * Math.sin(t * 1.3 - i * 0.65));
    });
    this.outerRing.rotation.z += dt * 0.035;

    // Very dark room for the story cutscene: only a thin rim keeps the car's silhouette readable.
    this._dark += ((cutscene ? 1 : 0) - this._dark) * (1 - Math.exp(-3.2 * dt));
    const dark = this._dark;
    const dim = (v, to) => v + (to - v) * dark;
    const fade = 1 - 0.975 * dark;
    this.keyLight.intensity = dim(this.keyLight.intensity, 7);
    this.fillLight.intensity = dim(this.fillLight.intensity, 3);
    this.rimLight.intensity = dim(this.rimLight.intensity, 115);
    this.travelLight.intensity = dim(this.travelLight.intensity, 2);
    this.frontLight.intensity = dim(this.frontLight.intensity, 0.03);
    this.hemiLight.intensity = dim(this.hemiLight.intensity, 0.025);
    this.ambientLight.intensity = dim(this.ambientLight.intensity, 0.02);
    this.scene.environmentIntensity = 1 - 0.985 * dark;
    for (const item of this.accentMaterials) item.mat.opacity *= fade;
    for (const item of this.blueMaterials) item.mat.opacity *= fade;
    this.leftScreen.material.opacity = fade;
    this.rightScreen.material.opacity = fade;
    if (this.floorGlow) this.floorGlow.material.opacity = 0.9 * fade;
    if (this.particles) this.particles.material.opacity = 0.6 * fade;

    // Particles drift upward and wrap.
    if (this.particles) {
      const pos = this.particles.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + this.particleSpeeds[i] * dt;
        if (y > 9.2) y = 0.2;
        pos.setY(i, y);
        pos.setX(i, pos.getX(i) + Math.sin(t * 0.2 + i) * 0.0015);
      }
      pos.needsUpdate = true;
      this.particles.material.color.set(this.accent);
    }
    if (this.carMesh) this.carMesh.userData.update?.({ steer: 0, speed: 0, brake: 0, drifting: false }, dt);
  }
}
