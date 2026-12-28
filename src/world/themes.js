import * as THREE from 'three';
import {
  addBox, addBeamBetween, addBillboard, addPylons, scatterSpots, clearOfTrack,
  windowsTexture, makeCrowdTexture, makeGlowTexture
} from './EnvironmentKit.js';
import { buildFraudTheme } from './fraudTheme.js';

// Each builder adds theme-specific scenery to the track world. A builder may return a controller
// with update(dt, t, beatState, preview) (the Fraud theme does).
// ctx: { group, geo, samples, N, width, half, rand, theme, accent, groundY, center, scatter, addPulse, addSection, addUpdater, addBuilding, addWindowLight, addCityLight, env, preview }

function billboardNear(ctx, idx, side, extra, opts) {
  const s = ctx.samples[((idx % ctx.N) + ctx.N) % ctx.N];
  const off = ctx.half + extra;
  const x = s.pos.x + s.right.x * side * off;
  const z = s.pos.z + s.right.z * side * off;
  const yaw = Math.atan2(-side * s.right.x, -side * s.right.z);
  const h = opts.height || 4.6;
  const y = s.pos.y + 3.2 + h / 2;
  const bb = addBillboard(ctx.group, { ...opts, x, y, z, yaw, height: h });
  ctx.addPulse(bb.material, { kind: 'opacity', base: 0.96, gain: 0.4 });
  // Support mast down to the road shoulder.
  addBeamBetween(ctx.group, new THREE.Vector3(x, s.pos.y - 0.2, z), new THREE.Vector3(x, y - h / 2 + 0.2, z), 0.16,
    new THREE.MeshStandardMaterial({ color: 0x1c232d, metalness: 0.8, roughness: 0.35 }));
  return bb;
}

function buildPineForest(ctx, count, palette, scaleMin = 0.85, scaleMax = 1.7) {
  const spots = scatterSpots(ctx.geo, ctx.rand, count, 7, 58, 2.0, { yFromRoad: true, jitter: 14 });
  if (!spots.length) return;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.2, 6);
  const lowGeo = new THREE.ConeGeometry(2.5, 5.2, 7);
  const topGeo = new THREE.ConeGeometry(1.7, 3.8, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2b2119, roughness: 0.9 });
  const lowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  const low = new THREE.InstancedMesh(lowGeo, lowMat, spots.length);
  const top = new THREE.InstancedMesh(topGeo, topMat, spots.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  spots.forEach((p, i) => {
    const sc = scaleMin + ctx.rand() * (scaleMax - scaleMin);
    const rot = ctx.rand() * Math.PI * 2;
    dummy.position.set(p.x, p.y + 2.0 * sc, p.z); dummy.rotation.set(0, rot, 0); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, p.y + 5.7 * sc, p.z); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    low.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, p.y + 8.6 * sc, p.z); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    top.setMatrixAt(i, dummy.matrix);
    col.set(palette[Math.floor(ctx.rand() * palette.length)]).multiplyScalar(0.82 + ctx.rand() * 0.3);
    low.setColorAt(i, col);
    top.setColorAt(i, col.clone().offsetHSL(0, -0.03, 0.05));
  });
  trunks.instanceMatrix.needsUpdate = true; low.instanceMatrix.needsUpdate = true; top.instanceMatrix.needsUpdate = true;
  if (low.instanceColor) low.instanceColor.needsUpdate = true;
  if (top.instanceColor) top.instanceColor.needsUpdate = true;
  trunks.frustumCulled = low.frustumCulled = top.frustumCulled = false;
  ctx.group.add(trunks, low, top);
}

// --------------------------------------------------------------------------------------------
// 1. METROPOLIS
// --------------------------------------------------------------------------------------------
function metropolis(ctx) {
  const { group, geo, samples, N, rand, width, half, groundY, center, scatter } = ctx;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const windowPalette = ['#ffd28a', '#8fd4ff', '#ff8fbf', '#fff4dc', '#70ffe0'];
  // The window glow uses a white-window map, so the emissive colour alone sets the light colour:
  // in a Music Rally every tower's windows take the colour of the current section.
  const facadeMats = [11, 29, 47, 71].map((seed, i) => {
    const tex = windowsTexture(seed, windowPalette);
    const glowTex = windowsTexture(seed, ['#ffffff']);
    const baseEmissive = i % 2 ? 0xbfe0ff : 0xffe6c8;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex, emissiveMap: glowTex,
      emissive: baseEmissive, emissiveIntensity: 0.92,
      metalness: 0.52, roughness: 0.36, envMapIntensity: 1.0
    });
    ctx.addWindowLight(mat, baseEmissive, 0.92);
    return mat;
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x070b12, metalness: 0.75, roughness: 0.35 });
  const neonColors = [0x3cc8ff, 0xff3b8d, 0xff9a3c, 0x7d6bff, 0xeaf5ff];

  // Mid-rise towers that frame the road. Each tower is a group based at ground level, so the
  // Music Rally show can lower and raise the whole tower (body, roof, antenna, beacon, strip).
  const spots = scatter(72, 24, 105, 13, { groundY, jitter: 12 });
  spots.forEach((p, i) => {
    const w = 12 + rand() * 15, d = 12 + rand() * 16;
    if (!clearOfTrack(geo, p.x, p.z, Math.hypot(w, d) * 0.52, 3)) return;
    const h = 28 + rand() * 98;
    const mat = facadeMats[i % facadeMats.length];
    const tower = new THREE.Group();
    tower.position.set(p.x, groundY, p.z);
    tower.rotation.y = p.sample.heading + (rand() - 0.5) * 0.25;
    group.add(tower);
    const b = new THREE.Mesh(boxGeo, mat);
    b.position.set(0, h / 2 - 0.2, 0);
    b.scale.set(w, h, d);
    tower.add(b);
    // Roof cap + antenna on some towers.
    addBox(tower, w * 0.92, 0.7, d * 0.92, roofMat, 0, h + 0.15, 0);
    if (i % 3 === 0) {
      addBox(tower, 0.28, 7 + rand() * 8, 0.28, roofMat, 0, h + 5, 0);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3147, toneMapped: false });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 8), beaconMat);
      beacon.position.set(0, h + 9 + rand() * 4, 0);
      tower.add(beacon);
    }
    // Occasional vertical neon corner strip; its colour follows the rally show.
    if (i % 2 === 0) {
      const col = neonColors[i % neonColors.length];
      const stripMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, toneMapped: false });
      const strip = new THREE.Mesh(boxGeo, stripMat);
      const sy = Math.min(h * 0.5, 34);
      strip.position.set(w / 2 + 0.06, h * 0.64, 0);
      strip.scale.set(0.34, sy, 0.34);
      tower.add(strip);
      ctx.addCityLight(stripMat, col, { baseOpacity: 0.85 });
    }
    ctx.addBuilding(tower, { height: h, x: p.x, z: p.z, baseY: groundY });
  });

  // Distant megatowers silhouette, also based at ground level so they move with the show.
  for (let n = 0; n < 34; n++) {
    const a = rand() * Math.PI * 2;
    const r = 205 + rand() * 250;
    const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
    if (!clearOfTrack(geo, x, z, 16, 4)) continue;
    const h = 90 + rand() * 170, w = 16 + rand() * 18, d = 16 + rand() * 18;
    const tower = new THREE.Group();
    tower.position.set(x, groundY, z);
    tower.rotation.y = rand() * Math.PI;
    group.add(tower);
    const b = new THREE.Mesh(boxGeo, facadeMats[n % facadeMats.length]);
    b.position.set(0, h / 2, 0); b.scale.set(w, h, d);
    tower.add(b);
    addBox(tower, w * 0.85, 1.2, d * 0.85, roofMat, 0, h + 0.3, 0);
    if (n % 2 === 0) {
      const col = neonColors[n % neonColors.length];
      const stripMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, toneMapped: false });
      const strip = new THREE.Mesh(boxGeo, stripMat);
      strip.position.set(0, h * 0.72, 0); strip.scale.set(0.5, h * 0.55, 0.5);
      tower.add(strip);
      ctx.addCityLight(stripMat, col, { baseOpacity: 0.9 });
    }
    ctx.addBuilding(tower, { height: h, x, z, baseY: groundY });
  }

  // Neon roadside billboards.
  const titles = [
    ['VANTAGE', 'RACE CLUB // NIGHT DISTRICT', '#39c6ff'],
    ['NEON DISTRICT', 'SECTOR 01', '#ff4fa3'],
    ['METROPOLIS', 'OPEN ALL NIGHT', '#ffa43c'],
    ['ELECTRIC', 'CITY PERFORMANCE', '#8f7bff'],
    ['RACE CLUB', 'LIVE 3D SHOWROOM', '#3ce8ff'],
    ['24H', 'MOTORSPORT NEVER SLEEPS', '#ffb347'],
    ['SYNC', 'MUSIC RALLY // 90–225 BPM', '#ff4fa3'],
    ['VPI', 'PERFORMANCE INDEX', '#3ce8ff'],
    ['PULSE', 'ELEVATED HIGHWAY', '#7d8cff'],
    ['VANTAGE', 'SECTOR 01 // START', '#eaf5ff']
  ];
  titles.forEach(([title, subtitle, accent], i) => {
    const idx = Math.round((i + 0.45) / titles.length * N);
    billboardNear(ctx, idx, i % 2 === 0 ? 1 : -1, 5.4 + (i % 3) * 1.2, { title, subtitle, width: 12.5, height: 4.4, accent });
  });

  // Street-light pylons.
  const pylons = addPylons(group, geo, { step: 7, height: 7.4, offset: 2.9, colors: [0xd2eaff, 0x60d5ff, 0xff70ca], glowGain: 1.3 });
  ctx.addPulse(pylons.material, { kind: 'dim', base: 0.92, gain: 0.16, gainScale: 0.45 });

  // Slow traffic light streams high above the city.
  const airMat = new THREE.MeshBasicMaterial({ color: 0xff5566, toneMapped: false });
  const airGeo = new THREE.SphereGeometry(0.22, 6, 6);
  const air = new THREE.InstancedMesh(airGeo, airMat, 28);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    const a = rand() * Math.PI * 2, r = 60 + rand() * 180;
    dummy.position.set(center.x + Math.cos(a) * r, 45 + rand() * 70, center.z + Math.sin(a) * r);
    dummy.updateMatrix(); air.setMatrixAt(i, dummy.matrix);
  }
  air.instanceMatrix.needsUpdate = true; air.frustumCulled = false;
  group.add(air);
  ctx.addUpdater((dt, t) => { air.rotation.y += dt * 0.012; });
}

// --------------------------------------------------------------------------------------------
// 2. COASTLINE
// --------------------------------------------------------------------------------------------
function coastline(ctx) {
  const { group, geo, samples, N, rand, width, half, groundY, center, scatter, theme } = ctx;
  const ocean = addBox(group, 3600, 0.1, 3600, new THREE.MeshStandardMaterial({
    color: 0x13527d, metalness: 0.9, roughness: 0.17, envMapIntensity: 1.7
  }), center.x, -4.9, center.z);
  ocean.receiveShadow = true;
  // A thin brighter shimmer plane just above the water catches the low sun.
  const shimmerMat = new THREE.MeshBasicMaterial({ color: 0xffa766, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const shimmer = addBox(group, 3000, 0.02, 3000, shimmerMat, center.x, -4.82, center.z);

  // Warm cliffs and rock outcrops beside the causeway.
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMats = [0x8a5a3e, 0x6e4632, 0xa46d4a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0.04, flatShading: true }));
  scatter(40, 5, 30, 3.2, { yFromRoad: true, jitter: 10 }).forEach((p, i) => {
    const m = new THREE.Mesh(rockGeo, rockMats[i % rockMats.length]);
    const sx = 2.5 + rand() * 5.5, sy = 1.8 + rand() * 4, sz = 2.5 + rand() * 5;
    m.position.set(p.x, p.y - 1.0 + sy * 0.25, p.z);
    m.scale.set(sx, sy, sz); m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    group.add(m);
  });

  // Coastal pines.
  buildPineForest(ctx, 120, [0x3e5b3e, 0x47683f, 0x526b43, 0x2f4c3a], 0.8, 1.55);

  // Low white villas with terracotta roofs.
  const wallMats = [0xe9e1d3, 0xf2c8a4, 0xdcd9d2, 0xf4eee4].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, metalness: 0.04 }));
  const roofMats = [0xb55434, 0xc76a42, 0x8f432e].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffca7a, toneMapped: false });
  scatter(30, 22, 72, 7.5, { yFromRoad: true, jitter: 12 }).forEach((p, i) => {
    const w = 8 + rand() * 6, d = 8 + rand() * 6, h = 4 + rand() * 3.5;
    const g = new THREE.Group();
    g.position.set(p.x, p.y - 0.3, p.z);
    g.rotation.y = p.sample.heading + (rand() - 0.5) * 0.5;
    addBox(g, w, h, d, wallMats[i % wallMats.length], 0, h / 2, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.51, 2.6 + rand() * 1.2, 4), roofMats[i % roofMats.length]);
    roof.position.y = h + 1.35; roof.rotation.y = Math.PI / 4;
    g.add(roof);
    addBox(g, w * 0.5, 0.22, 0.08, windowMat, 0, h * 0.62, d / 2 + 0.05);
    group.add(g);
  });

  // Bridge towers with cables at three points along the coast.
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b8, metalness: 0.25, roughness: 0.65 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x4a525e, metalness: 0.8, roughness: 0.35 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff5a3c, toneMapped: false });
  [0.24, 0.5, 0.76].forEach((f) => {
    const s = samples[Math.round(f * N) % N];
    const g = new THREE.Group();
    g.position.copy(s.pos); g.rotation.y = s.heading;
    const towerX = half + 5.4;
    for (const sx of [-1, 1]) {
      addBox(g, 2.3, 30, 2.4, towerMat, sx * towerX, 15, 0);
      addBox(g, 2.9, 1.0, 3.0, towerMat, sx * towerX, 30.2, 0);
      for (const fz of [-1, 1]) {
        addBeamBetween(g, new THREE.Vector3(sx * towerX, 29.4, 0), new THREE.Vector3(sx * (half + 1.4), 1.1, fz * 23), 0.075, cableMat);
        addBeamBetween(g, new THREE.Vector3(sx * towerX, 24.0, 0), new THREE.Vector3(sx * (half + 1.0), 0.9, fz * 14), 0.06, cableMat);
      }
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), beaconMat);
      b.position.set(sx * towerX, 31.2, 0); g.add(b);
    }
    addBox(g, towerX * 2 + 1.8, 1.6, 2.0, towerMat, 0, 29.6, 0);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xffa25a, toneMapped: false });
    addBox(g, towerX * 2 - 2, 0.16, 0.12, stripMat, 0, 29.6, -1.05);
    addBox(g, towerX * 2 - 2, 0.16, 0.12, stripMat, 0, 29.6, 1.05);
    ctx.addPulse(stripMat, { kind: 'opacity', base: 0.85, gain: 0.25, gainScale: 0.4 });
    group.add(g);
  });

  // Roadside boards.
  billboardNear(ctx, Math.round(N * 0.08), 1, 6.2, { title: 'COASTLINE RUN', subtitle: 'SUNSET HIGHWAY // SECTOR 02', width: 13, height: 4.6, accent: '#ffb066' });
  billboardNear(ctx, Math.round(N * 0.43), -1, 6.5, { title: 'OCEAN DRIVE', subtitle: 'HOLD THE LINE', width: 11, height: 4.2, accent: '#ffcf8a' });
  billboardNear(ctx, Math.round(N * 0.84), 1, 6.2, { title: 'VANTAGE', subtitle: 'RACE CLUB // COAST DIVISION', width: 12, height: 4.4, accent: '#4fd7ff' });

  ctx.addPulse(shimmerMat, { kind: 'opacity', base: 0.07, gain: 0.05, gainScale: 0.6 });
  addPylons(group, geo, { step: 9, height: 6.8, offset: 3.0, colors: [0xffe1b8, 0xffc27d, 0xfff2dd], glowGain: 1.2 });
  ctx.addUpdater((dt, t) => {
    shimmer.position.y = -4.82 + Math.sin(t * 0.6) * 0.01;
  });
}

// --------------------------------------------------------------------------------------------
// 3. INDUSTRIAL
// --------------------------------------------------------------------------------------------
function industrial(ctx) {
  const { group, geo, samples, N, rand, width, half, groundY, center, scatter } = ctx;
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a333e, metalness: 0.82, roughness: 0.38 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x7a4a2e, metalness: 0.55, roughness: 0.62 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x10151c, metalness: 0.7, roughness: 0.42 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b4148, metalness: 0.18, roughness: 0.86 });
  const warmMat = new THREE.MeshBasicMaterial({ color: 0xffb25e, toneMapped: false });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3047, toneMapped: false });
  const containerGeo = new THREE.BoxGeometry(6.2, 2.55, 2.5);

  // Warehouses, each built as one small group aligned to the road.
  scatter(26, 25, 86, 16, { groundY, jitter: 12 }).forEach((p, i) => {
    const w = 18 + rand() * 18, d = 22 + rand() * 18, h = 7 + rand() * 6.5;
    if (!clearOfTrack(geo, p.x, p.z, Math.hypot(w, d) * 0.5, 3)) return;
    const g = new THREE.Group();
    g.position.set(p.x, groundY, p.z);
    g.rotation.y = p.sample.heading + (rand() - 0.5) * 0.22;
    addBox(g, w, h, d, i % 3 === 0 ? rustMat : steelMat, 0, h / 2, 0);
    addBox(g, w + 1.0, 0.55, d + 1.0, roofMat, 0, h + 0.25, 0);
    // Lit clerestory windows on the track-facing wall.
    const fx = -p.side * (w / 2 + 0.04);
    addBox(g, 0.08, 1.15, d * 0.62, warmMat, fx, h * 0.68, 0);
    addBox(g, 0.08, 0.42, d * 0.62, warmMat, fx, h * 0.42 - 2, 0);
    // Ridge vents.
    for (const z of [-d * 0.25, d * 0.25]) addBox(g, w * 0.3, 0.5, 1.2, steelMat, 0, h + 0.75, z);
    group.add(g);
    ctx.addPulse(warmMat, { kind: 'dim', base: 0.92, gain: 0.13, gainScale: 0.45 });
  });

  // Storage tanks.
  scatter(18, 28, 84, 8.5, { groundY, jitter: 10 }).forEach((p, i) => {
    const r = 4 + rand() * 4.5, h = 10 + rand() * 9;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), i % 3 === 0 ? rustMat : steelMat);
    tank.position.set(p.x, groundY + h / 2, p.z); group.add(tank);
    const top = new THREE.Mesh(new THREE.ConeGeometry(r * 1.02, 2.0, 20), roofMat);
    top.position.set(p.x, groundY + h + 1.0, p.z); group.add(top);
    addBox(group, 0.5, 0.7, 0.5, warmMat, p.x, groundY + h * 0.55, p.z + r + 0.05);
  });

  // Smokestacks with red beacons.
  scatter(10, 40, 100, 5, { groundY, jitter: 12 }).forEach((p) => {
    const h = 34 + rand() * 22;
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.0, h, 12), concreteMat);
    stack.position.set(p.x, groundY + h / 2, p.z); group.add(stack);
    addBox(group, 2.5, 1.2, 2.5, steelMat, p.x, groundY + h + 0.2, p.z);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), redMat);
    beacon.position.set(p.x, groundY + h + 1.25, p.z); group.add(beacon);
  });

  // Shipping containers stacked in small blocks.
  const spots = scatter(120, 20, 72, 4, { groundY, jitter: 14 });
  const containers = new THREE.InstancedMesh(containerGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.54 }), spots.length * 3);
  const dummy = new THREE.Object3D();
  const colors = [0xc75a2a, 0x2f6f8f, 0xd5a438, 0x8f2f31, 0x3e7a58, 0x5c6470, 0xd7d3ca];
  const col = new THREE.Color();
  let ci = 0;
  spots.forEach((p) => {
    const stack = 1 + Math.floor(rand() * 3);
    const yaw = p.sample.heading + (rand() - 0.5) * 0.16;
    const scl = 0.9 + rand() * 0.25;
    for (let s = 0; s < stack; s++) {
      dummy.position.set(p.x + (rand() - 0.5) * 0.5, groundY + 1.3 + s * 2.58, p.z + (rand() - 0.5) * 0.5);
      dummy.rotation.set(0, yaw, 0); dummy.scale.set(scl, 1, 1); dummy.updateMatrix();
      containers.setMatrixAt(ci, dummy.matrix);
      col.set(colors[Math.floor(rand() * colors.length)]);
      containers.setColorAt(ci, col);
      ci++;
    }
  });
  containers.count = ci;
  containers.instanceMatrix.needsUpdate = true;
  if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
  containers.frustumCulled = false;
  group.add(containers);

  // Dockside gantry cranes.
  scatter(5, 48, 90, 18, { groundY, jitter: 12 }).forEach((p) => {
    const g = new THREE.Group();
    g.position.set(p.x, groundY, p.z);
    const dir = -p.side; // local X axis points toward the track
    g.rotation.y = p.sample.heading;
    addBox(g, 1.8, 40, 1.8, steelMat, dir * 4, 20, 4);
    addBox(g, 1.8, 40, 1.8, steelMat, dir * 4, 20, -4);
    addBox(g, 30, 1.1, 1.5, steelMat, dir * 14, 40, 0);
    addBox(g, 10, 0.9, 1.2, rustMat, -dir * 2, 39.3, 0);
    addBeamBetween(g, new THREE.Vector3(dir * 25, 39.4, 0), new THREE.Vector3(dir * 25, 20 + rand() * 6, 0), 0.08, roofMat);
    addBox(g, 1.4, 1.2, 1.4, rustMat, dir * 25, 19.5, 0);
    addBox(g, 0.9, 0.9, 0.9, warmMat, dir * 4, 41, 4);
    addBox(g, 0.9, 0.9, 0.9, warmMat, dir * 4, 41, -4);
    group.add(g);
  });

  // Distant refinery silhouette.
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2, r = 200 + rand() * 240;
    const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
    if (!clearOfTrack(geo, x, z, 15, 4)) continue;
    const h = 55 + rand() * 90;
    addBox(group, 14 + rand() * 22, h, 14 + rand() * 22, roofMat, x, groundY + h / 2, z, rand() * 3);
    addBox(group, 1.2, 12, 1.2, warmMat, x, groundY + h + 5, z);
  }

  const titles = [
    ['IRON DISTRICT', 'DOCKLANDS // FREIGHT 09', '#ffab4f'],
    ['HEAVY HAUL', 'MAXIMUM LOAD', '#ff7a2e'],
    ['FREIGHT', 'TERMINAL 03', '#5de1ff'],
    ['VANTAGE', 'INDUSTRIAL DIVISION', '#ffb25e'],
    ['SHIFT', 'NIGHT CREW', '#ffcf7a']
  ];
  titles.forEach(([title, subtitle, accent], i) => {
    billboardNear(ctx, Math.round((i + 0.3) / titles.length * N), i % 2 === 0 ? -1 : 1, 5.8 + (i % 2) * 1.2, { title, subtitle, width: 12, height: 4.3, accent });
  });

  addPylons(group, geo, { step: 9, height: 7.2, offset: 3.0, colors: [0xffb057, 0xffd08a, 0x7fe6ff], glowGain: 1.25 });

  // Low drifting dust plume.
  const dustCount = 90;
  const pos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = rand() * Math.PI * 2, r = 30 + rand() * 180;
    pos[i * 3] = center.x + Math.cos(a) * r;
    pos[i * 3 + 1] = 4 + rand() * 30;
    pos[i * 3 + 2] = center.z + Math.sin(a) * r;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x9a8a7c, size: 0.55, transparent: true, opacity: 0.18, depthWrite: false }));
  group.add(dust);
  ctx.addUpdater((dt, t) => {
    const p = dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * 0.5;
      if (y > 36) y = 4;
      p.setY(i, y);
    }
    p.needsUpdate = true;
  });
}

// --------------------------------------------------------------------------------------------
// 4. MOUNTAIN
// --------------------------------------------------------------------------------------------
function mountain(ctx) {
  const { group, geo, samples, N, rand, groundY, center, scatter } = ctx;
  // Distant peaks ring the whole circuit.
  const rockMats = [0x263b4d, 0x2d4458, 0x1f3347, 0x394f62].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, metalness: 0.02, flatShading: true }));
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xe9eff5, roughness: 0.78, metalness: 0.02, flatShading: true });
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2;
    const r = 205 + rand() * 290;
    const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
    if (!clearOfTrack(geo, x, z, 28, 4)) continue;
    const radius = 65 + rand() * 95, height = 80 + rand() * 175;
    const m = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 7), rockMats[i % rockMats.length]);
    m.position.set(x, groundY + height / 2 - 5, z); m.rotation.y = rand() * Math.PI;
    group.add(m);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.41, height * 0.31, 7), snowMat);
    cap.position.set(x, groundY + height - height * 0.16 - 5 + 0.6, z); cap.rotation.y = m.rotation.y + 0.2;
    group.add(cap);
  }

  // Forest that follows the road elevation.
  buildPineForest(ctx, 260, [0x1f4a3b, 0x285842, 0x1b4036, 0x33664a, 0x244f3a], 0.8, 1.85);

  // Rocks near the road.
  const rGeo = new THREE.DodecahedronGeometry(1, 0);
  scatter(42, 5, 26, 2.2, { yFromRoad: true, jitter: 8 }).forEach((p, i) => {
    const m = new THREE.Mesh(rGeo, rockMats[i % rockMats.length]);
    const sy = 0.7 + rand() * 2.2;
    m.position.set(p.x, p.y + sy * 0.2 - 0.15, p.z);
    m.scale.set(0.9 + rand() * 2.0, sy, 0.9 + rand() * 2.0);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    group.add(m);
  });

  // Alpine cabins with warm windows.
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a3d28, roughness: 0.86, metalness: 0.03 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a2019, roughness: 0.8, metalness: 0.08 });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffbf68, toneMapped: false });
  scatter(9, 15, 40, 7, { yFromRoad: true, jitter: 10 }).forEach((p, i) => {
    const g = new THREE.Group();
    g.position.set(p.x, p.y - 0.25, p.z);
    g.rotation.y = p.sample.heading + (rand() - 0.5) * 0.4;
    const w = 7 + rand() * 3, d = 6 + rand() * 3, h = 3.8 + rand() * 1.6;
    addBox(g, w, h, d, woodMat, 0, h / 2, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.56, 3.0, 4), roofMat);
    roof.position.y = h + 1.5; roof.rotation.y = Math.PI / 4; g.add(roof);
    addBox(g, w * 0.45, 0.7, 0.08, windowMat, 0, h * 0.6, d / 2 + 0.05);
    addBox(g, 0.55, 2.2, 0.55, roofMat, w * 0.25, h + 3.0, -d * 0.15);
    group.add(g);
    ctx.addPulse(windowMat, { kind: 'dim', base: 0.95, gain: 0.1, gainScale: 0.4 });
  });

  billboardNear(ctx, Math.round(N * 0.05), 1, 5.8, { title: 'ALPINE ASCENT', subtitle: 'HIGH PASS // SECTOR 04', width: 11.5, height: 4.1, accent: '#ffcf8f' });
  billboardNear(ctx, Math.round(N * 0.55), -1, 6.0, { title: 'SUMMIT', subtitle: 'ELEVATION 1,240 M', width: 10.5, height: 3.9, accent: '#e8f2ff' });

  addPylons(group, geo, { step: 11, height: 5.8, offset: 3.0, colors: [0xffd9a1, 0xfff0d6, 0xffc070], glowGain: 1.2 });

  // Slow mist sheets across the valley.
  const mistMat = new THREE.MeshBasicMaterial({ color: 0xbfd1df, transparent: true, opacity: 0.045, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const mists = [];
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, r = 70 + rand() * 110;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(150 + rand() * 100, 16 + rand() * 12), mistMat);
    m.position.set(center.x + Math.cos(a) * r, 10 + rand() * 24, center.z + Math.sin(a) * r);
    m.rotation.y = rand() * Math.PI;
    group.add(m); mists.push({ m, speed: 0.6 + rand() * 0.8, y: m.position.y });
  }
  ctx.addUpdater((dt, t) => {
    for (const s of mists) {
      s.m.position.x += s.speed * dt;
      s.m.position.y = s.y + Math.sin(t * 0.13 + s.speed * 4) * 1.2;
    }
  });
}

// --------------------------------------------------------------------------------------------
// 5. FUTURE CIRCUIT
// --------------------------------------------------------------------------------------------
function future(ctx) {
  const { group, geo, samples, N, rand, width, half, groundY, center, scatter } = ctx;
  const crowdTex = makeCrowdTexture(19);
  const crowdMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: crowdTex, emissiveMap: crowdTex, emissive: 0x6688aa, emissiveIntensity: 0.55,
    metalness: 0.25, roughness: 0.7
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x101722, metalness: 0.6, roughness: 0.42 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, metalness: 0.65, roughness: 0.28, envMapIntensity: 1.2 });
  const supportMat = new THREE.MeshStandardMaterial({ color: 0x252e3a, metalness: 0.85, roughness: 0.3 });

  // Grandstands with roofs, crowd rows and light fascias.
  const stands = [
    { frac: 0.018, len: 0.064, side: 1 },
    { frac: 0.047, len: 0.05, side: -1 },
    { frac: 0.39, len: 0.045, side: -1 },
    { frac: 0.67, len: 0.052, side: 1 }
  ];
  stands.forEach((spec) => {
    const i0 = Math.round(spec.frac * N);
    const mid = samples[((i0 + Math.round(spec.len * N * 0.5)) % N + N) % N];
    const arcLen = spec.len * geo.length;
    const g = new THREE.Group();
    g.position.copy(mid.pos); g.rotation.y = mid.heading;
    const base = half + 5.6;
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const off = spec.side * (base + r * 2.25);
      addBox(g, 2.25, 1.15, arcLen * 0.94, r % 2 === 0 ? crowdMat : crowdMat, off, 0.58 + r * 1.05, 0);
      addBox(g, 0.15, 1.2, arcLen * 0.96, seatMat, off + spec.side * 1.14, 0.58 + r * 1.05, 0);
    }
    const topX = spec.side * (base + rows * 2.25 + 0.6);
    const roof = addBox(g, rows * 2.25 + 3.8, 0.34, arcLen * 1.04, roofMat, spec.side * (base + rows * 1.12 + 0.4), 8.5, 0, 0, spec.side * 0.14);
    addBox(g, 0.34, 8.6, 0.34, supportMat, spec.side * (base + rows * 2.25 + 0.2), 4.3, -arcLen * 0.4);
    addBox(g, 0.34, 8.6, 0.34, supportMat, spec.side * (base + rows * 2.25 + 0.2), 4.3, 0);
    addBox(g, 0.34, 8.6, 0.34, supportMat, spec.side * (base + rows * 2.25 + 0.2), 4.3, arcLen * 0.4);
    // Glowing fascia along the roof edge facing the track.
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.9, toneMapped: false });
    addBox(g, 0.22, 0.2, arcLen * 1.02, edgeMat, spec.side * (base - 1.4), 8.08, 0);
    ctx.addPulse(edgeMat, { kind: 'opacity', base: 0.85, gain: 0.25, gainScale: 0.5 });
    ctx.addSection(edgeMat, 0x45e8ff);
    group.add(g);
  });

  // Clean, technical buildings behind the circuit.
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x121c29, metalness: 0.8, roughness: 0.22, envMapIntensity: 1.3 });
  const bandMat = new THREE.MeshBasicMaterial({ color: 0x4de2ff, toneMapped: false });
  scatter(16, 36, 100, 16, { groundY, jitter: 12 }).forEach((p, i) => {
    const w = 22 + rand() * 20, d = 18 + rand() * 18, h = 12 + rand() * 28;
    if (!clearOfTrack(geo, p.x, p.z, Math.hypot(w, d) * 0.52, 3)) return;
    const g = new THREE.Group();
    g.position.set(p.x, groundY, p.z); g.rotation.y = p.sample.heading + (rand() - 0.5) * 0.2;
    addBox(g, w, h, d, glassMat, 0, h / 2, 0);
    addBox(g, w + 1.2, 0.5, d + 1.2, roofMat, 0, h + 0.25, 0);
    addBox(g, w * 0.84, 0.3, 0.08, bandMat, 0, h * 0.45, d / 2 + 0.05);
    addBox(g, w * 0.6, 0.25, 0.08, bandMat, 0, h * 0.68, d / 2 + 0.05);
    addBox(g, 0.08, h * 0.7, 0.3, bandMat, w / 2 + 0.05, h * 0.55, d * 0.3);
    group.add(g);
  });

  // Light towers around the circuit.
  const towerPositions = [];
  for (let i = 0; i < N; i += 26) {
    const s = samples[i];
    for (const side of [-1, 1]) towerPositions.push({ x: s.pos.x + s.right.x * side * (half + 3.4), z: s.pos.z + s.right.z * side * (half + 3.4), y: s.pos.y, side });
  }
  const poleGeo = new THREE.BoxGeometry(0.34, 1, 0.34);
  const poles = new THREE.InstancedMesh(poleGeo, supportMat, towerPositions.length);
  const headGeo = new THREE.BoxGeometry(3.0, 0.42, 1.1);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const heads = new THREE.InstancedMesh(headGeo, headMat, towerPositions.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  towerPositions.forEach((p, i) => {
    const h = 24 + (i % 3) * 2;
    dummy.position.set(p.x, p.y + h / 2, p.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, h, 1); dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, p.y + h + 0.2, p.z); dummy.scale.set(1, 1, 1);
    dummy.rotation.y = samples[Math.floor(i / 2) * 26 % N]?.heading || 0; dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
    col.set(i % 2 === 0 ? 0xe8fbff : 0x77e8ff); heads.setColorAt(i, col);
  });
  poles.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  poles.frustumCulled = heads.frustumCulled = false;
  group.add(poles, heads);

  // Low glowing track-edge markers.
  addPylons(group, geo, { step: 10, height: 3.2, offset: 2.35, colors: [0x5eeaff, 0xffffff, 0x4e9bff], glowGain: 1.25, scale: 0.85 });

  // Holographic timing arches over the track.
  [0.22, 0.48, 0.74].forEach((f, i) => {
    const s = samples[Math.round(f * N) % N];
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(half + 4.2, 0.14, 8, 72, Math.PI), ringMat);
    arch.position.copy(s.pos); arch.position.y += 0.15; arch.rotation.y = s.heading;
    group.add(arch);
    ctx.addPulse(ringMat, { kind: 'opacity', base: 0.48, gain: 0.42, gainScale: 1.0 });
    ctx.addSection(ringMat, 0x45e8ff);
    // Inner thin echo.
    const echoMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const echo = new THREE.Mesh(new THREE.TorusGeometry(half + 3.5, 0.045, 6, 72, Math.PI), echoMat);
    echo.position.copy(s.pos); echo.position.y += 0.15; echo.rotation.y = s.heading;
    group.add(echo);
    ctx.addPulse(echoMat, { kind: 'opacity', base: 0.22, gain: 0.3, gainScale: 0.8 });
  });

  const titles = [
    ['VANTAGE CIRCUIT', 'SECTOR 05 // FLAGSHIP FACILITY', '#45e8ff'],
    ['LIVE TIMING', 'EVERY SECTOR COUNTS', '#f4f8fc'],
    ['RACE CLUB', 'FUTURE PERFORMANCE', '#4b9bff'],
    ['VPI', 'PURE PERFORMANCE INDEX', '#45e8ff'],
    ['SYNC', 'MUSIC RALLY', '#ff55c8'],
    ['GRAND PRIX', 'VANTAGE RACING SERIES', '#f4f8fc']
  ];
  titles.forEach(([title, subtitle, accent], i) => {
    const idx = Math.round((i + 0.6) / titles.length * N);
    billboardNear(ctx, idx, i % 2 === 0 ? -1 : 1, 5.9 + (i % 2) * 0.8, { title, subtitle, width: 12.5, height: 4.3, accent });
  });

  // Floor grid gives the facility its clean, technical base.
  const grid = new THREE.GridHelper(1900, 190, 0x4adfff, 0x11313d);
  grid.position.set(center.x, groundY + 0.04, center.z);
  grid.material.transparent = true; grid.material.opacity = 0.22; grid.material.depthWrite = false;
  group.add(grid);

  // Two giant orbital rings frame the facility.
  const orbitMat = new THREE.MeshBasicMaterial({ color: 0x2fb9e8, transparent: true, opacity: 0.32, toneMapped: false });
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(130, 0.55, 6, 96), orbitMat);
  orbit.position.set(center.x - 150, 70, center.z - 60); orbit.rotation.x = 1.1; orbit.rotation.y = 0.4;
  group.add(orbit);
  const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(96, 0.38, 6, 96), orbitMat);
  orbit2.position.set(center.x + 165, 58, center.z + 40); orbit2.rotation.x = 1.3; orbit2.rotation.y = -0.5;
  group.add(orbit2);
  ctx.addPulse(orbitMat, { kind: 'opacity', base: 0.26, gain: 0.16, gainScale: 0.35 });
  ctx.addUpdater((dt) => { orbit.rotation.z += dt * 0.018; orbit2.rotation.z -= dt * 0.022; });
}

// --------------------------------------------------------------------------------------------
// 6. FRAUD LAYER (alternate visualizer track exclusive to The Shattering Circle)
// --------------------------------------------------------------------------------------------
function fraud(ctx) {
  return buildFraudTheme(ctx);
}

export const THEME_BUILDERS = { metropolis, coastline, industrial, mountain, future, fraud };
