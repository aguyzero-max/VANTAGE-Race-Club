// Fraud Layer theme: the alternate visualizer track for The Shattering Circle.
//
// One circular hotel corridor (the track ring itself) with:
//   - a rotating hotel shell: red carpet, red damask wallpaper, wood wainscot, tall doors, sconces, 12 chandeliers;
//   - portal doors in the outer wall opening onto an office ring (filing cabinets, cubicles, drop ceiling, fluorescent panels);
//   - portal doors in the inner wall opening onto a supermarket ring (shelves, freezers, checkouts, mannequins, carts, tube lights);
//   - loose furniture and debris used by the choreography in systems/FraudController.js.
// The two pocket rings sit outside the hotel at rest (bigger inside than the doorway) and scale / rotate / flip
// through the corridor when the music drives them. All reactivity is in the environment; the camera is untouched.

import * as THREE from 'three';
import { addBox } from './EnvironmentKit.js';
import {
  ringBand, ringWallArcs, makeFraudTextures, makeFraudMats, makeFraudGeos,
  makeChandelier, makeChair, makeMannequin, makeCart, makeCubicleCluster
} from './fraudKit.js';
import { clamp, wrapAngle } from '../systems/utils.js';
import { FraudController } from '../systems/FraudController.js';

const TAU = Math.PI * 2;

export function buildFraudTheme(ctx) {
  const { group: root, samples, N, center, rand } = ctx;
  const cx = center.x, cz = center.z;
  let sumR = 0;
  for (const s of samples) sumR += Math.hypot(s.pos.x - cx, s.pos.z - cz);
  const R = sumR / N;
  const HW = 17.5, Rin = R - HW, Rout = R + HW, HH = 10.5;
  const OFF_IN = Rout + 0.2, OFF_OUT = Rout + 22.5, OFF_H = 6.8;
  const MART_IN = Rin - 20.5, MART_OUT = Rin - 0.2, MART_H = 8.6;
  const T = makeFraudTextures();
  const mats = makeFraudMats(T);
  const geos = makeFraudGeos();

  const at = (a, r) => [Math.sin(a) * r, Math.cos(a) * r];

  // ---- Portal layout ----------------------------------------------------------------------------
  // Wide portal bays: big enough to see the pocket rooms while driving past.
  const OUT_W = 7.0, OUT_H = 8.0, IN_W = 9.0, IN_H = 8.2;
  const portalOutAngles = Array.from({ length: 8 }, (_, k) => (k + 0.5) * (TAU / 8));
  const portalInAngles = Array.from({ length: 4 }, (_, k) => (k + 0.5) * (TAU / 4));
  const holeOut = portalOutAngles.map((a) => ({ a, half: Math.atan2(OUT_W / 2, Rout) }));
  const holeIn = portalInAngles.map((a) => ({ a, half: Math.atan2(IN_W / 2, Rin) }));

  // ---- Hotel ring -------------------------------------------------------------------------------
  const hotel = new THREE.Group();
  hotel.position.set(cx, 0, cz);
  root.add(hotel);

  const carpet = ringBand(Rin, Rout, 0.035, 128, mats.carpet, 3, 3, 6);
  carpet.name = 'fraud_carpet';
  hotel.add(carpet);
  for (const rr of [[R - 14.15, R - 13.75], [R + 13.75, R + 14.15]]) {
    hotel.add(ringBand(rr[0], rr[1], 0.06, 128, mats.gold, 1, 1));
  }
  // Walls: wood wainscot below, wallpaper above, vertical gaps at the portals.
  hotel.add(ringWallArcs(Rout, 2.3, HH, mats.wallpaper, holeOut, 4));
  hotel.add(ringWallArcs(Rout, 0, 2.3, mats.wood, holeOut, 3));
  hotel.add(ringWallArcs(Rin, 2.3, HH, mats.wallpaper, holeIn, 4));
  hotel.add(ringWallArcs(Rin, 0, 2.3, mats.wood, holeIn, 3));
  for (const rr of [Rout - 0.12, Rin + 0.12]) {
    const mould = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.16, 6, 96), mats.trim);
    mould.rotation.x = Math.PI / 2; mould.position.y = HH - 0.2;
    hotel.add(mould);
  }
  hotel.add(ringBand(Rin, Rout, HH, 96, mats.hotelCeil, 5, 5));
  // Ceiling beams.
  {
    const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.woodSolid, 24);
    const d = new THREE.Object3D();
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU;
      d.position.set(Math.sin(a) * R, HH - 0.28, Math.cos(a) * R);
      d.rotation.set(0, a, 0); d.scale.set(0.34, 0.55, Rout - Rin); d.updateMatrix();
      beams.setMatrixAt(k, d.matrix);
    }
    beams.instanceMatrix.needsUpdate = true; beams.frustumCulled = false;
    hotel.add(beams);
  }
  // Tall closed doors (instanced) on both walls.
  {
    const doorGeo = new THREE.BoxGeometry(1.78, 4.4, 0.14);
    const list = [];
    for (const pa of portalOutAngles) for (const off of [-0.31, -0.17, 0.17, 0.31]) {
      const a = pa + off; list.push({ a, r: Rout - 0.1, rot: a + Math.PI });
    }
    for (const pa of portalInAngles) for (const off of [-0.66, -0.44, -0.22, 0.22, 0.44, 0.66]) {
      const a = pa + off; list.push({ a, r: Rin + 0.1, rot: a });
    }
    const doors = new THREE.InstancedMesh(doorGeo, mats.door, list.length);
    const d = new THREE.Object3D();
    list.forEach((it, i) => {
      const [x, z] = at(it.a, it.r);
      d.position.set(x, 2.2, z); d.rotation.set(0, it.rot, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      doors.setMatrixAt(i, d.matrix);
    });
    doors.instanceMatrix.needsUpdate = true; doors.frustumCulled = false;
    hotel.add(doors);
  }
  // Fragile doors: separate leaves that disappear in the broken state after the coda.
  const fragileDoors = [];
  {
    const doorGeo = new THREE.BoxGeometry(1.78, 4.4, 0.14);
    const list = [
      [0.12, Rout - 0.1, Math.PI], [0.66, Rout - 0.1, Math.PI], [1.57, Rout - 0.1, Math.PI], [3.14, Rin + 0.1, 0], [4.71, Rout - 0.1, Math.PI],
      [0.3, Rin + 0.1, 0], [1.1, Rin + 0.1, 0], [2.4, Rin + 0.1, 0], [3.4, Rin + 0.1, 0], [4.9, Rin + 0.1, 0]
    ];
    for (const [a, r, flip] of list) {
      const m = new THREE.Mesh(doorGeo, mats.door);
      const [x, z] = at(a, r);
      m.position.set(x, 2.2, z); m.rotation.y = a + flip;
      hotel.add(m); fragileDoors.push(m);
    }
  }
  // Doorways that open straight into darkness.
  for (const [a, r, facing] of [[1.57, Rout - 0.14, Math.PI], [4.71, Rout - 0.14, Math.PI], [1.57, Rin + 0.14, 0], [4.71, Rin + 0.14, 0]]) {
    const g = new THREE.Group();
    const [x, z] = at(a, r);
    g.position.set(x, 0, z); g.rotation.y = a + facing;
    const dark = addBox(g, 1.7, 3.9, 0.05, mats.black, 0, 1.95, 0);
    addBox(g, 2.1, 0.22, 0.3, mats.woodSolid, 0, 4.0, 0.08);
    addBox(g, 0.2, 4.1, 0.3, mats.woodSolid, -0.95, 2.05, 0.08);
    addBox(g, 0.2, 4.1, 0.3, mats.woodSolid, 0.95, 2.05, 0.08);
    dark.renderOrder = 1;
    hotel.add(g);
  }
  // Wall sconces (warm lamps).
  {
    const pts = [];
    for (const pa of portalOutAngles) for (const off of [-0.24, 0.24]) pts.push({ a: pa + off, r: Rout - 0.2, rot: pa + off + Math.PI });
    for (const pa of portalInAngles) for (const off of [-0.77, -0.55, -0.33, -0.11, 0.11, 0.33, 0.55, 0.77]) pts.push({ a: pa + off, r: Rin + 0.2, rot: pa + off });
    const sconces = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.36, 0.13), mats.warm, pts.length);
    const d = new THREE.Object3D();
    pts.forEach((p, i) => {
      const [x, z] = at(p.a, p.r);
      d.position.set(x, 3.9, z); d.rotation.set(0, p.rot, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      sconces.setMatrixAt(i, d.matrix);
    });
    sconces.instanceMatrix.needsUpdate = true; sconces.frustumCulled = false;
    hotel.add(sconces);
  }
  // Red velvet curtains flanking each portal bay.
  {
    const list = [];
    for (const a of portalOutAngles) for (const s of [-1, 1]) list.push({ a: a + (s * (OUT_W / 2 + 0.95)) / Rout, r: Rout - 0.5 });
    for (const a of portalInAngles) for (const s of [-1, 1]) list.push({ a: a + (s * (IN_W / 2 + 0.95)) / Rin, r: Rin + 0.5 });
    const cur = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 7.6, 0.32), mats.curtain, list.length);
    const d = new THREE.Object3D();
    list.forEach((p, i) => {
      const [x, z] = at(p.a, p.r);
      d.position.set(x, 3.8, z); d.rotation.set(0, p.a, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      cur.setMatrixAt(i, d.matrix);
    });
    cur.instanceMatrix.needsUpdate = true; cur.frustumCulled = false;
    hotel.add(cur);
  }
  // Chandeliers: 12 hanging pivots that swing over the road.
  const chandeliers = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU + 0.26;
    const c = makeChandelier(mats, geos, R, HH, a);
    hotel.add(c.pivot);
    const ecc = 0.55 + 0.75 * (((k * 37) % 10) / 10);
    chandeliers.push({ idx: k, ...c, ecc, ph: k * 1.7, f1: 0.85 + 0.35 * ecc, f2: 0.65 + 0.5 * ecc, dim: false });
  }

  // ---- Portals ----------------------------------------------------------------------------------
  // lag: how far the portalOut / portalIn value must rise before this bay opens (staggered doors).
  const makePortal = (a, radius, facing, glowMat, patchMat, w, h, lag) => {
    const g = new THREE.Group();
    const [x, z] = at(a, radius);
    g.position.set(x, 0, z);
    g.rotation.y = a + (facing < 0 ? Math.PI : 0);
    addBox(g, 0.55, h + 0.5, 0.9, mats.woodSolid, -(w / 2 + 0.28), (h + 0.5) / 2, 0);
    addBox(g, 0.55, h + 0.5, 0.9, mats.woodSolid, w / 2 + 0.28, (h + 0.5) / 2, 0);
    addBox(g, w + 1.1, 0.55, 0.95, mats.gold, 0, h + 0.27, 0);
    addBox(g, w + 0.2, 0.1, 1.0, mats.gold, 0, 0.05, 0);
    const patchH = Math.max(0.1, HH - (h + 0.55));
    addBox(g, w + 1.1, patchH, 0.4, patchMat, 0, h + 0.55 + patchH / 2, -0.05);
    // Closed shutter (dark); it hides when the bay opens onto the pocket room.
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mats.black);
    dark.position.set(0, h / 2 + 0.05, 0.04); g.add(dark);
    // Neon frame around the opening: it glows when open but never covers the view.
    const glow = new THREE.Group();
    addBox(glow, w + 0.26, 0.18, 0.14, glowMat, 0, h + 0.06, 0.12);
    addBox(glow, w + 0.26, 0.18, 0.14, glowMat, 0, 0.12, 0.12);
    addBox(glow, 0.18, h + 0.2, 0.14, glowMat, -(w / 2 + 0.04), h / 2 + 0.06, 0.12);
    addBox(glow, 0.18, h + 0.2, 0.14, glowMat, w / 2 + 0.04, h / 2 + 0.06, 0.12);
    glow.visible = false; g.add(glow);
    hotel.add(g);
    return { group: g, dark, glow, a, lag };
  };
  const outLag = [0, 0.62, 0.25, 0, 0.72, 0.38, 0.72, 0.12];
  const inLag = [0.3, 0, 0.62, 0.14];
  const portalsOut = portalOutAngles.map((a, k) => makePortal(a, Rout, -1, mats.glowOffice, mats.patch, OUT_W, OUT_H, outLag[k]));
  const portalsIn = portalInAngles.map((a, k) => makePortal(a, Rin, 1, mats.glowMart, mats.patch, IN_W, IN_H, inLag[k]));

  // ---- Office pocket ring (outer, hidden behind the outer wall at rest) -------------------------
  const office = new THREE.Group();
  office.position.set(cx, 0, cz);
  root.add(office);
  office.add(ringBand(OFF_IN, OFF_OUT, 0.055, 128, mats.officeFloor, 2.4, 2.4));
  office.add(ringBand(OFF_IN, OFF_OUT, OFF_H, 96, mats.officeCeil, 2.4, 2.4));
  office.add(ringWallArcs(OFF_OUT, 0, 1.3, mats.officeWallLo, [], 3));
  office.add(ringWallArcs(OFF_OUT, 1.3, OFF_H, mats.officeWallHi, [], 3));
  office.add(ringWallArcs(OFF_IN, 0, 0.4, mats.metal, [], 4));
  // Filing cabinet rows, like two aisles of tall dark cabinets.
  {
    const list = [];
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * TAU + 0.06;
      const [x1, z1] = at(a, OFF_IN + 5.2), [x2, z2] = at(a, OFF_OUT - 5.2);
      list.push({ x: x1, z: z1, rot: a }, { x: x2, z: z2, rot: a + Math.PI });
    }
    const cab = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.cabinet, list.length);
    const d = new THREE.Object3D();
    list.forEach((it, i) => {
      d.position.set(it.x, 1.275, it.z); d.rotation.set(0, it.rot, 0); d.scale.set(1.35, 2.55, 0.85); d.updateMatrix();
      cab.setMatrixAt(i, d.matrix);
    });
    cab.instanceMatrix.needsUpdate = true; cab.frustumCulled = false;
    office.add(cab);
  }
  // Fluorescent ceiling panels (drop ceiling lights).
  {
    const list = [];
    for (const rr of [OFF_IN + 4.5, OFF_IN + 11, OFF_IN + 17.5]) {
      for (let k = 0; k < 34; k++) {
        const a = (k / 34) * TAU + 0.07;
        if (rand() < 0.14) continue;
        list.push({ a, r: rr });
      }
    }
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(Math.PI / 2);
    const panels = new THREE.InstancedMesh(pg, mats.panel, list.length);
    const d = new THREE.Object3D();
    list.forEach((p, i) => {
      const [x, z] = at(p.a, p.r);
      d.position.set(x, OFF_H - 0.04, z); d.rotation.set(0, p.a, 0); d.scale.set(2.7, 1, 1.3); d.updateMatrix();
      panels.setMatrixAt(i, d.matrix);
    });
    panels.instanceMatrix.needsUpdate = true; panels.frustumCulled = false;
    office.add(panels);
  }
  // Cubicle clusters (they slam into place on accents).
  const clusterAngles = [0.55, 2.65, 4.72];
  const CR = (OFF_IN + OFF_OUT) / 2;
  const clusters = clusterAngles.map((a, k) => {
    const c = makeCubicleCluster(mats, geos);
    const [x, z] = at(a, CR);
    c.group.position.set(x, 0, z); c.group.rotation.y = a;
    office.add(c.group);
    return { ...c, basePos: { x, z }, tan: { x: Math.cos(a), z: -Math.sin(a) }, rad: { x: Math.sin(a), z: Math.cos(a) }, dir: k % 2 ? -1 : 1 };
  });
  // Loose office chairs standing in the office floor.
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + 0.3;
    const ch = makeChair(mats, geos);
    const [x, z] = at(a, OFF_IN + 8.5);
    ch.position.set(x, 0.05, z); ch.rotation.y = a + 1.1;
    office.add(ch);
  }
  const officeLight = new THREE.DirectionalLight(0xa8dcff, 0);
  officeLight.position.set(cx + 10, 80, cz + 15);
  officeLight.target.position.set(cx, 0, cz);
  root.add(officeLight, officeLight.target);

  // ---- Supermarket pocket ring (inner, hidden behind the inner wall at rest) --------------------
  const mart = new THREE.Group();
  mart.position.set(cx, 0, cz);
  root.add(mart);
  mart.add(ringBand(MART_IN, MART_OUT, 0.11, 128, mats.superFloor, 2.0, 2.0));
  mart.add(ringBand(MART_IN, MART_OUT, MART_H, 96, mats.martCeil, 4, 4));
  mart.add(ringWallArcs(MART_IN, 0, MART_H, mats.superWall, [], 2.4));
  // Hanging fluorescent tubes.
  {
    const list = [];
    for (const rr of [MART_IN + 4, MART_IN + 10, MART_IN + 16]) {
      for (let k = 0; k < 30; k++) list.push({ a: (k / 30) * TAU + 0.05, r: rr });
    }
    const tubes = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 0.09, 0.2), mats.martFluoro, list.length);
    const d = new THREE.Object3D();
    list.forEach((p, i) => {
      const [x, z] = at(p.a, p.r);
      d.position.set(x, 6.2, z); d.rotation.set(0, p.a, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      tubes.setMatrixAt(i, d.matrix);
    });
    tubes.instanceMatrix.needsUpdate = true; tubes.frustumCulled = false;
    mart.add(tubes);
  }
  // Grocery shelf gondolas.
  {
    const list = [];
    const skip = [1.05, 4.2, 2.4];
    for (const rr of [MART_IN + 7.5, MART_IN + 14.5]) {
      for (let k = 0; k < 74; k++) {
        const a = (k / 74) * TAU + 0.03;
        if (skip.some((sa) => Math.abs(wrapAngle(a - sa)) < 0.24)) continue;
        list.push({ a, r: rr });
      }
    }
    const shelves = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.products, list.length);
    const d = new THREE.Object3D();
    list.forEach((p, i) => {
      const [x, z] = at(p.a, p.r);
      d.position.set(x, 1.085, z); d.rotation.set(0, p.a, 0); d.scale.set(3.3, 2.13, 0.95); d.updateMatrix();
      shelves.setMatrixAt(i, d.matrix);
    });
    shelves.instanceMatrix.needsUpdate = true; shelves.frustumCulled = false;
    mart.add(shelves);
  }
  // Static freezer cabinets.
  {
    const freezers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats.freezerFront, 12);
    const d = new THREE.Object3D();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + 0.21;
      const [x, z] = at(a, MART_OUT - 2.4);
      d.position.set(x, 1.1, z); d.rotation.set(0, a + Math.PI, 0); d.scale.set(1.75, 2.2, 0.9); d.updateMatrix();
      freezers.setMatrixAt(k, d.matrix);
    }
    freezers.instanceMatrix.needsUpdate = true; freezers.frustumCulled = false;
    mart.add(freezers);
  }
  // Animated freezers: bodies tilt and glass doors swing open in the slow collapse.
  const freezerAngles = [0.2, 1.25, 2.3, 3.35, 4.4, 5.45];
  const freezers = freezerAngles.map((a, k) => {
    const g = new THREE.Group();
    const [x, z] = at(a, MART_OUT - 2.4);
    g.position.set(x, 0.07, z); g.rotation.y = a + Math.PI;
    const yaw = a + Math.PI;
    addBox(g, 0.1, 2.25, 0.95, mats.freezerSide, -0.95, 1.125, 0);
    addBox(g, 0.1, 2.25, 0.95, mats.freezerSide, 0.95, 1.125, 0);
    addBox(g, 1.9, 0.12, 0.95, mats.freezerSide, 0, 2.19, 0);
    addBox(g, 1.9, 0.14, 0.95, mats.freezerSide, 0, 0.07, 0);
    const panel = new THREE.Mesh(geos.freezerPanel, mats.freezerFront);
    panel.position.set(0, 1.12, 0.34); g.add(panel);
    const hinge = new THREE.Group();
    hinge.position.set(-0.9, 1.12, 0.46);
    const door = new THREE.Mesh(geos.freezerDoor, mats.freezerDoor);
    door.position.set(0.9, 0, 0);
    hinge.add(door);
    g.add(hinge);
    mart.add(g);
    return { group: g, hinge, yaw, ph: k * 1.9, dir: k % 2 ? 1 : -1 };
  });
  // Checkout lanes.
  for (const a of [1.05, 4.2]) {
    const g = new THREE.Group();
    const [x, z] = at(a, MART_IN + 9);
    g.position.set(x, 0.11, z); g.rotation.y = a + Math.PI;
    addBox(g, 3.2, 1.05, 1.0, mats.counter, 0, 0.525, 0);
    addBox(g, 2.2, 0.05, 0.7, mats.belt, -0.3, 1.09, 0);
    addBox(g, 0.45, 0.42, 0.42, mats.metal, 1.2, 1.26, 0);
    addBox(g, 0.36, 0.26, 0.04, mats.screen, 1.2, 1.5, 0.12);
    addBox(g, 0.06, 2.3, 0.06, mats.metal, 1.52, 1.2, -0.35);
    addBox(g, 0.32, 0.1, 0.32, mats.martFluoro, 1.52, 2.4, -0.35);
    mart.add(g);
  }
  // Mannequins in a display row and empty carts.
  for (let k = 0; k < 4; k++) {
    const a = 2.24 + k * 0.13;
    const m = makeMannequin(mats, geos);
    const [x, z] = at(a, MART_OUT - 1.8);
    m.position.set(x, 0.07, z); m.rotation.y = a + Math.PI;
    mart.add(m);
  }
  for (const a of [0.15, 0.35, 3.3, 5.0]) {
    const c = makeCart(mats, geos);
    const [x, z] = at(a, MART_OUT - 4);
    c.position.set(x, 0.11, z); c.rotation.y = a + 0.7;
    mart.add(c);
  }

  // ---- Props that slide into the hotel corridor on accents (not part of any ring) ----------------
  const props = [];
  for (const a of [2.2, 5.25]) {
    const g = new THREE.Group();
    addBox(g, 1.15, 2.05, 0.95, mats.vendingSide, 0, 1.025, 0);
    const front = new THREE.Mesh(geos.vendorFront, mats.vendingFront);
    front.position.set(0, 1.06, 0.49); g.add(front);
    root.add(g);
    props.push({ kind: 'vending', group: g, a, yaw: a + Math.PI, anchorR: Rout - 0.78, restR: Rout + 2.2 });
  }
  for (const a of [1.06, 4.2]) {
    const g = new THREE.Group();
    const shel = new THREE.Mesh(geos.shelfGondola, mats.products); shel.position.y = 1.06; g.add(shel);
    addBox(g, 3.5, 0.12, 1.08, mats.woodSolid, 0, 2.18, 0);
    addBox(g, 0.1, 2.12, 1.06, mats.woodSolid, -1.73, 1.06, 0);
    addBox(g, 0.1, 2.12, 1.06, mats.woodSolid, 1.73, 1.06, 0);
    root.add(g);
    props.push({ kind: 'shelf', group: g, a, yaw: a, anchorR: Rout - 0.98, restR: Rout + 2.6 });
  }

  // ---- Loose tumbling furniture (mannequins, office chairs, carts) -------------------------------
  const loose = [];
  const addLoose = (kind, obj, count) => {
    for (let k = 0; k < count; k++) {
      root.add(obj);
      loose.push({ kind, obj, active: false, a: 0, r: R, y: 0, vy: 0, speed: 0, sx: 0, sy: 0, sz: 0 });
    }
  };
  for (let k = 0; k < 6; k++) addLoose('mannequin', makeMannequin(mats, geos), 1);
  for (let k = 0; k < 8; k++) addLoose('chair', makeChair(mats, geos), 1);
  for (let k = 0; k < 4; k++) addLoose('cart', makeCart(mats, geos), 1);
  for (const L of loose) L.obj.visible = false;

  // ---- Debris pool: ceiling tiles, product boxes, carpet pieces ---------------------------------
  const debris = [];
  const addDebris = (type, mesh) => { root.add(mesh); mesh.visible = false; debris.push({ type, mesh, active: false, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, life: 0 }); };
  for (let k = 0; k < 12; k++) addDebris('tile', new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), mats.debrisTile));
  for (let k = 0; k < 10; k++) addDebris('box', new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.5), mats.products));
  for (let k = 0; k < 8; k++) addDebris('carpet', new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), mats.debrisCarpet));

  // Debris and loose objects live in root coordinates; move the carpet into the hotel group.
  const carpetData = { mesh: carpet, base: new Float32Array(carpet.geometry.attributes.position.array) };

  return new FraudController({
    root, cx, cz, R, HW, HH, OFF_H, MART_H, mats, geos, env: ctx.env,
    hotel, office, mart, portalsOut, portalsIn, chandeliers, clusters, freezers, props, loose, debris,
    fragileDoors, officeLight, carpet: carpetData
  });
}
