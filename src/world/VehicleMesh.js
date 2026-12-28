import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getPaint } from '../systems/VehicleSystem.js';

// Stylised procedural vehicles. Each model has its own proportions and silhouette, so the
// vehicle classes read differently even in a still frame. All models face +Z.

export const MODEL_LOOKS = {
  hatch:          { L: 4.05, W: 1.82, wb: 2.55, r: 0.33, clr: 0.22, noseTop: 0.62, belt: 0.88, deck: 0.93, cf: 0.74, cr: -1.58, rf: 0.18, rr: -1.22, roofH: 1.48, wing: 0.12, fin: 0, frontStrip: false, rearStrip: false },
  sedan:          { L: 4.58, W: 1.86, wb: 2.72, r: 0.34, clr: 0.22, noseTop: 0.64, belt: 0.90, deck: 0.93, cf: 0.86, cr: -1.56, rf: 0.20, rr: -1.10, roofH: 1.45, wing: 0.14, fin: 0, frontStrip: false, rearStrip: false },
  coupe:          { L: 4.45, W: 1.90, wb: 2.68, r: 0.35, clr: 0.20, noseTop: 0.58, belt: 0.82, deck: 0.86, cf: 0.68, cr: -1.38, rf: 0.06, rr: -0.88, roofH: 1.28, wing: 0.28, fin: 0, frontStrip: false, rearStrip: true },
  coupe_wide:     { L: 4.58, W: 2.02, wb: 2.72, r: 0.36, clr: 0.19, noseTop: 0.57, belt: 0.81, deck: 0.85, cf: 0.70, cr: -1.42, rf: 0.04, rr: -0.92, roofH: 1.26, wing: 0.5, fin: 0, frontStrip: false, rearStrip: true },
  muscle:         { L: 4.95, W: 1.98, wb: 2.95, r: 0.37, clr: 0.23, noseTop: 0.66, belt: 0.86, deck: 0.89, cf: 0.86, cr: -1.62, rf: 0.20, rr: -1.12, roofH: 1.32, wing: 0.2, fin: 0, frontStrip: false, rearStrip: false },
  muscle_lwb:     { L: 5.20, W: 2.04, wb: 3.15, r: 0.38, clr: 0.24, noseTop: 0.67, belt: 0.87, deck: 0.90, cf: 1.00, cr: -1.75, rf: 0.32, rr: -1.25, roofH: 1.33, wing: 0.34, fin: 0, frontStrip: false, rearStrip: false },
  super:          { L: 4.55, W: 2.02, wb: 2.70, r: 0.35, clr: 0.17, noseTop: 0.50, belt: 0.76, deck: 0.80, cf: 0.55, cr: -1.25, rf: -0.02, rr: -0.78, roofH: 1.10, wing: 0.52, fin: 0.12, frontStrip: false, rearStrip: true },
  super_track:    { L: 4.62, W: 2.08, wb: 2.72, r: 0.36, clr: 0.16, noseTop: 0.48, belt: 0.74, deck: 0.78, cf: 0.58, cr: -1.25, rf: 0.0, rr: -0.72, roofH: 1.08, wing: 0.8, fin: 0.2, frontStrip: false, rearStrip: true },
  hyper:          { L: 4.70, W: 2.06, wb: 2.78, r: 0.36, clr: 0.15, noseTop: 0.46, belt: 0.72, deck: 0.77, cf: 0.55, cr: -1.28, rf: -0.08, rr: -0.70, roofH: 1.04, wing: 0.84, fin: 0.3, frontStrip: true, rearStrip: true },
  hyper_longtail: { L: 4.98, W: 2.10, wb: 2.95, r: 0.36, clr: 0.15, noseTop: 0.44, belt: 0.71, deck: 0.77, cf: 0.55, cr: -1.45, rf: -0.10, rr: -0.92, roofH: 1.00, wing: 0.66, fin: 0.28, frontStrip: true, rearStrip: true },
  drift:          { L: 4.35, W: 1.92, wb: 2.60, r: 0.34, clr: 0.20, noseTop: 0.60, belt: 0.84, deck: 0.88, cf: 0.62, cr: -1.35, rf: 0.05, rr: -0.82, roofH: 1.26, wing: 0.7, fin: 0, frontStrip: false, rearStrip: true },
  drift_wide:     { L: 4.50, W: 2.08, wb: 2.66, r: 0.35, clr: 0.19, noseTop: 0.58, belt: 0.83, deck: 0.87, cf: 0.66, cr: -1.40, rf: 0.08, rr: -0.86, roofH: 1.23, wing: 0.96, fin: 0, frontStrip: false, rearStrip: true },
  special_arrow:  { L: 4.72, W: 2.02, wb: 2.85, r: 0.36, clr: 0.14, noseTop: 0.42, belt: 0.68, deck: 0.74, cf: 0.62, cr: -1.45, rf: -0.15, rr: -0.80, roofH: 1.00, wing: 0.52, fin: 0.34, frontStrip: true, rearStrip: true },
  special_proto:  { L: 4.88, W: 2.12, wb: 2.90, r: 0.36, clr: 0.13, noseTop: 0.40, belt: 0.66, deck: 0.74, cf: 0.58, cr: -1.55, rf: -0.20, rr: -0.95, roofH: 0.96, wing: 0.88, fin: 0.38, frontStrip: true, rearStrip: true }
};

let glowTexture = null;
function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 64, 4, 128, 64, 100);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(255,255,255,.72)');
  g.addColorStop(0.7, 'rgba(255,255,255,.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.translate(128, 64); ctx.scale(1, 0.5); ctx.translate(-128, -64);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
  ctx.restore();
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

function addMesh(parent, geometry, material, pos = null, rot = null) {
  const m = new THREE.Mesh(geometry, material);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return m;
}

function profileBody(L, clr, noseTop, belt, deck, cf) {
  const s = new THREE.Shape();
  const rear = -L / 2;
  const front = L / 2;
  s.moveTo(rear + 0.07, clr);
  s.lineTo(front - 0.10, clr);
  s.lineTo(front, clr + 0.13);
  s.lineTo(front - 0.015, noseTop);
  s.lineTo(front - 0.22, noseTop + 0.035);
  s.quadraticCurveTo(front - 0.7, noseTop + 0.05, cf + 0.54, belt - 0.035);
  s.lineTo(cf + 0.12, belt);
  s.lineTo(rear + 0.28, deck);
  s.lineTo(rear + 0.06, deck - 0.03);
  s.lineTo(rear, deck - 0.12);
  s.lineTo(rear, clr + 0.16);
  s.closePath();
  return s;
}

function cabinProfile(model) {
  const { belt, cr, cf, rr, rf, roofH } = model;
  const s = new THREE.Shape();
  s.moveTo(cr, belt - 0.035);
  s.lineTo(cr + 0.16, belt + 0.035);
  s.quadraticCurveTo(rr - 0.18, roofH - 0.02, rr, roofH);
  s.lineTo(rf + 0.2, roofH);
  s.quadraticCurveTo(rf - 0.04, roofH - 0.03, cf, belt - 0.035);
  s.closePath();
  return s;
}

function extrudeAcross(shape, width, bevel = 0.055) {
  const depth = Math.max(0.2, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8, steps: 1
  });
  geo.rotateY(-Math.PI / 2);
  // ExtrudeGeometry adds the bevel outside 0..depth on both ends, so the mesh runs from
  // -(depth/2 + bevel) to +(depth/2 + bevel) after rotation. Translate by depth/2 (not
  // width/2) to keep the body exactly centred on x = 0 and symmetric left to right.
  geo.translate(depth / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a complete vehicle group.
 * @param {object} view Vehicle view from getVehicleView()
 * @param {{ghost?:boolean, simple?:boolean, paint?:object}} options
 */
export function createVehicleMesh(view, options = {}) {
  const { ghost = false } = options;
  const base = view.base || view;
  const look = MODEL_LOOKS[base.model] || MODEL_LOOKS.coupe;
  const paint = options.paint || (view.paint ? getPaint(view.paintId) : { hex: base.paint, metalness: 0.72, roughness: 0.22 });
  const accentHex = view.classInfo?.accent || '#38b6ff';
  const car = new THREE.Group();
  car.name = `vehicle_${base.id}`;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paint.hex, metalness: paint.metalness ?? 0.72, roughness: paint.roughness ?? 0.22,
    clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.45
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x05090f, metalness: 0.92, roughness: 0.05, clearcoat: 1.0, envMapIntensity: 2.0,
    transparent: true, opacity: 0.95
  });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x0c0e12, metalness: 0.65, roughness: 0.34, envMapIntensity: 1.0 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc6d0da, metalness: 1.0, roughness: 0.16, envMapIntensity: 1.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x040506, roughness: 0.88, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: view.classId === 'drift' ? 0xe6e6e6 : 0xcdd6df, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.3 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 4.2, toneMapped: false });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0xff2638, emissive: 0xff1428, emissiveIntensity: 2.4, toneMapped: false });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.3, toneMapped: false });

  const { L, W, wb, r, clr, noseTop, belt, deck, cf, cr, rr, rf, roofH, wing, fin } = look;

  // Main body silhouette.
  const bodyGeo = extrudeAcross(profileBody(L, clr, noseTop, belt, deck, cf), W, 0.065);
  const body = addMesh(car, bodyGeo, paintMat);
  body.name = 'body';

  // Glasshouse and roof panel.
  const cabinWidth = W * (base.class === 'special' || base.class === 'hyper' ? 0.74 : 0.8);
  const cabinGeo = extrudeAcross(cabinProfile(look), cabinWidth, 0.04);
  addMesh(car, cabinGeo, glassMat);
  const roofLen = Math.max(0.5, rf - rr + 0.12);
  const roof = addMesh(car, new RoundedBoxGeometry(W * 0.66, 0.055, roofLen, 3, 0.03), paintMat, [0, roofH + 0.035, (rf + rr) / 2 + 0.02]);
  roof.name = 'roof';

  // Fender flares over the wheels.
  for (const z of [wb / 2, -wb / 2]) {
    addMesh(car, new RoundedBoxGeometry(W + 0.075, 0.15, 0.98, 3, 0.055), paintMat, [0, 2 * r + 0.015, z]);
    // Dark arch liner makes the wheel opening read clearly.
    addMesh(car, new RoundedBoxGeometry(W + 0.085, 0.055, 0.74, 2, 0.02), carbonMat, [0, 2 * r + 0.07, z]);
  }

  // Side skirts and mirrors.
  addMesh(car, new RoundedBoxGeometry(W + 0.05, 0.085, wb - 0.7, 2, 0.025), carbonMat, [0, clr + 0.035, 0]);
  for (const sx of [-1, 1]) {
    addMesh(car, new RoundedBoxGeometry(0.17, 0.085, 0.22, 2, 0.035), paintMat, [sx * (W / 2 + 0.08), belt + 0.06, cf + 0.08]);
    addMesh(car, new RoundedBoxGeometry(0.035, 0.055, 0.9, 2, 0.018), accentMat, [sx * (W / 2 + 0.038), clr + 0.25, 0.0]);
  }

  // Front splitter, lower intake and canards.
  addMesh(car, new RoundedBoxGeometry(W * 1.03, 0.045, 0.46, 2, 0.02), carbonMat, [0, clr - 0.005, L / 2 - 0.06]);
  addMesh(car, new RoundedBoxGeometry(W * 0.56, 0.13, 0.06, 2, 0.02), carbonMat, [0, clr + 0.16, L / 2 + 0.005]);
  if (['super', 'hyper', 'drift', 'special', 'sport'].includes(base.class)) {
    for (const sx of [-1, 1]) {
      addMesh(car, new RoundedBoxGeometry(0.24, 0.03, 0.3, 2, 0.012), carbonMat, [sx * (W / 2 - 0.04), clr + 0.21, L / 2 - 0.04], [0, 0, sx * -0.14]);
    }
  }

  // Rear diffuser and fins.
  addMesh(car, new RoundedBoxGeometry(W * 0.8, 0.12, 0.3, 2, 0.02), carbonMat, [0, clr + 0.06, -L / 2 + 0.04]);
  for (const x of [-W * 0.24, -W * 0.08, W * 0.08, W * 0.24]) {
    addMesh(car, new THREE.BoxGeometry(0.035, 0.14, 0.36), carbonMat, [x, clr + 0.07, -L / 2 + 0.02]);
  }

  // Headlights.
  if (look.frontStrip) {
    addMesh(car, new THREE.BoxGeometry(W * 0.62, 0.04, 0.045), headMat, [0, noseTop - 0.045, L / 2 + 0.005]);
    for (const sx of [-1, 1]) {
      addMesh(car, new RoundedBoxGeometry(0.26, 0.065, 0.05, 2, 0.02), headMat, [sx * (W / 2 - 0.3), noseTop - 0.11, L / 2 + 0.002]);
    }
  } else {
    for (const sx of [-1, 1]) {
      addMesh(car, new RoundedBoxGeometry(0.38, 0.085, 0.055, 2, 0.022), headMat, [sx * (W / 2 - 0.38), noseTop - 0.065, L / 2 - 0.004]);
      addMesh(car, new RoundedBoxGeometry(0.23, 0.035, 0.065, 2, 0.012), accentMat, [sx * (W / 2 - 0.38), noseTop + 0.005, L / 2 - 0.025]);
    }
  }

  // Tail light bar and rear panel.
  addMesh(car, new RoundedBoxGeometry(W * 0.86, 0.16, 0.06, 2, 0.025), carbonMat, [0, deck - 0.2, -L / 2 + 0.025]);
  const brakeBar = addMesh(car, new THREE.BoxGeometry(W * (look.rearStrip ? 0.78 : 0.45), 0.052, 0.05), brakeMat, [0, deck - 0.15, -L / 2 - 0.015]);
  brakeBar.name = 'brakeBar';
  if (!look.rearStrip) {
    for (const sx of [-1, 1]) addMesh(car, new RoundedBoxGeometry(0.2, 0.12, 0.045, 2, 0.02), brakeMat, [sx * (W / 2 - 0.3), deck - 0.2, -L / 2 - 0.012]);
  }

  // Exhaust tips for combustion vehicles; a light bar for the electric prototypes.
  if (!['ev'].includes(base.engineAudio) && base.gears > 1) {
    for (const sx of [-1, 1]) {
      addMesh(car, new THREE.CylinderGeometry(0.055, 0.065, 0.24, 12), chromeMat, [sx * W * 0.22, clr + 0.07, -L / 2 - 0.05], [Math.PI / 2, 0, 0]);
    }
  } else {
    addMesh(car, new THREE.BoxGeometry(W * 0.46, 0.028, 0.05), accentMat, [0, clr + 0.15, -L / 2 - 0.02]);
  }

  // Rear wing. The wing size is part of each model's silhouette.
  if (wing > 0.1) {
    const wingH = 0.14 + wing * 0.24;
    const wingY = deck + wingH + 0.08;
    const wingLen = 0.18 + wing * 0.26;
    const wingW = W * (wing > 0.75 ? 1.02 : 0.94);
    addMesh(car, new RoundedBoxGeometry(wingW, 0.05, wingLen, 2, 0.022), base.class === 'drift' || base.class === 'special' || base.class === 'hyper' ? carbonMat : paintMat, [0, wingY, -L / 2 - 0.06]);
    for (const sx of [-1, 1]) {
      addMesh(car, new THREE.BoxGeometry(0.045, wingH, 0.2), carbonMat, [sx * W * 0.31, deck + wingH / 2 + 0.025, -L / 2 + 0.02]);
      addMesh(car, new THREE.BoxGeometry(0.04, wingH * 0.9 + 0.09, wingLen * 1.05), carbonMat, [sx * wingW * 0.5, wingY, -L / 2 - 0.06]);
    }
    // Accent stripe on the wing trailing edge.
    addMesh(car, new THREE.BoxGeometry(wingW * 0.7, 0.022, 0.045), accentMat, [0, wingY + 0.028, -L / 2 - 0.06 - wingLen / 2]);
  }

  // Shark fins / dorsal strakes on the extreme cars.
  if (fin > 0) {
    for (const sx of [-1, 1]) {
      addMesh(car, new THREE.BoxGeometry(0.035, 0.2 + fin * 0.35, 1.15), carbonMat, [sx * W * 0.3, deck + 0.1 + fin * 0.17, -L / 2 + 0.55], [0.06, 0, sx * -0.05]);
    }
    addMesh(car, new THREE.BoxGeometry(0.035, 0.14, 1.05), carbonMat, [0, deck + 0.11, -L / 2 + 0.65]);
  }

  // Hood vents / engine cover detail.
  if (base.class !== 'street') {
    for (const sx of [-1, 1]) {
      addMesh(car, new RoundedBoxGeometry(0.24, 0.02, 0.46, 2, 0.012), carbonMat, [sx * W * 0.22, noseTop + 0.055, L / 2 - 0.95], [0.025, 0, 0]);
    }
  }

  // Wheels. Front wheel groups steer; all wheels spin with road speed.
  // Both sides of an axle share the same outer tire face, set 1.25 cm inside the fender flare
  // (flare outer face is W/2 + 0.0375), so the rear tire grows inward only.
  const wheels = { front: [], rear: [] };
  const WHEEL_FRONT_W = 0.27, WHEEL_REAR_W = 0.31, TIRE_OUTSET = 0.025;
  for (const sx of [-1, 1]) {
    for (const [z, isFront] of [[wb / 2, true], [-wb / 2, false]]) {
      const wheel = new THREE.Group();
      const width = isFront ? WHEEL_FRONT_W : WHEEL_REAR_W;
      wheel.position.set(sx * (W / 2 + TIRE_OUTSET - width / 2), r, z);
      wheel.rotation.order = 'YXZ';
      const tire = addMesh(wheel, new THREE.CylinderGeometry(r, r, width, 24), tireMat, null, [0, 0, Math.PI / 2]);
      tire.name = 'tire';
      addMesh(wheel, new THREE.CylinderGeometry(r * 0.64, r * 0.64, width + 0.018, 20), rimMat, null, [0, 0, Math.PI / 2]);
      addMesh(wheel, new THREE.CylinderGeometry(r * 0.2, r * 0.2, width + 0.045, 12), carbonMat, null, [0, 0, Math.PI / 2]);
      for (let s = 0; s < 5; s++) {
        addMesh(wheel, new THREE.BoxGeometry(width + 0.032, 0.055, r * 1.13), rimMat, null, [s * Math.PI / 5, 0, 0]);
      }
      car.add(wheel);
      (isFront ? wheels.front : wheels.rear).push(wheel);
    }
  }

  // Under-car glow. It marks the car in dark scenes and never casts a shadow.
  let underglow = null;
  if (!ghost) {
    underglow = addMesh(car, new THREE.PlaneGeometry(W * 1.45, L * 1.28), new THREE.MeshBasicMaterial({
      map: getGlowTexture(), color: paint.hex, transparent: true, opacity: 0.52,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    }), [0, 0.045, 0], [-Math.PI / 2, 0, 0]);
    underglow.name = 'underglow';
    underglow.renderOrder = 2;
  }

  // Ghost hologram: replace every material with one translucent cyan shader.
  if (ghost) {
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0x58e9ff, transparent: true, opacity: 0.25, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
    });
    car.traverse((obj) => {
      if (obj.isMesh) { obj.material = ghostMat; obj.castShadow = false; obj.receiveShadow = false; }
    });
    car.userData.ghost = true;
  } else {
    car.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = obj !== underglow && obj.name !== 'underglow';
      obj.receiveShadow = false;
    });
  }

  // Place holder for the ground contact shadow / glow orientation.
  car.userData = {
    ...car.userData,
    vehicleId: base.id,
    look,
    bodyMaterial: paintMat,
    glassMaterial: glassMat,
    accentMaterial: accentMat,
    brakeMaterial: brakeMat,
    underglow,
    wheels,
    wheelRadius: r,
    brakeValue: 0,
    setPaint(newPaint) {
      paintMat.color.set(newPaint.hex);
      paintMat.metalness = newPaint.metalness ?? 0.72;
      paintMat.roughness = newPaint.roughness ?? 0.22;
      if (underglow) underglow.material.color.set(newPaint.hex);
    },
    update(state = {}, dt = 0) {
      if (ghost) return;
      const steer = state.steer || 0;
      const speed = state.speed || 0;
      for (const w of wheels.front) w.rotation.y = steer * 0.46;
      const spin = (speed / r) * dt;
      for (const list of [wheels.front, wheels.rear]) {
        for (const w of list) w.rotation.x += spin;
      }
      const braking = (state.brake || 0) > 0.08 || state.handbrake;
      brakeMat.emissiveIntensity = braking ? 5.8 : 2.2;
      if (underglow) {
        const target = 0.42 + (state.drifting ? 0.22 : 0.06) + Math.min(0.15, Math.abs(speed) * 0.006);
        underglow.material.opacity += (target - underglow.material.opacity) * Math.min(1, dt * 6);
      }
    }
  };
  return car;
}

/** A very light car silhouette for preview scenery and distant traffic. */
export function createTrafficCar(color = 0x8a94a0) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x05080d, metalness: 0.9, roughness: 0.08 });
  addMesh(g, new RoundedBoxGeometry(1.9, 0.55, 4.3, 2, 0.12), bodyMat, [0, 0.55, 0]);
  addMesh(g, new RoundedBoxGeometry(1.62, 0.48, 2.1, 2, 0.14), glassMat, [0, 0.98, -0.15]);
  const tail = new THREE.MeshBasicMaterial({ color: 0xff2638, toneMapped: false });
  addMesh(g, new THREE.BoxGeometry(1.4, 0.08, 0.04), tail, [0, 0.6, -2.17]);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.9 });
  for (const x of [-0.92, 0.92]) for (const z of [-1.35, 1.35]) {
    addMesh(g, new THREE.CylinderGeometry(0.33, 0.33, 0.25, 14), wheelMat, [x, 0.33, z], [0, 0, Math.PI / 2]);
  }
  return g;
}

export { addMesh as addCarMesh };
