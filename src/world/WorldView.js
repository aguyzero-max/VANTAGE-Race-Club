import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Showroom } from './Showroom.js';
import { buildTrackWorld, TRACK_THEMES } from './TrackWorld.js';
import { createVehicleMesh, createTrafficCar } from './VehicleMesh.js';
import { pointOnTrack } from '../systems/TrackGeometry.js';

function disposeMaterial(mat, seen) {
  if (!mat || seen.has(mat)) return;
  seen.add(mat);
  for (const key of ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'alphaMap', 'bumpMap']) {
    const tex = mat[key];
    if (tex && tex.isTexture && !tex.userData?.keep) {
      // Shared procedural textures are cached on the material only; dispose is safe per scene.
      try { tex.dispose(); } catch { /* ignore */ }
    }
  }
  try { mat.dispose(); } catch { /* ignore */ }
}

function disposeScene(scene, keepTextures = null) {
  if (!scene) return;
  scene.environment = null;
  const materials = new Set();
  const geometries = new Set();
  scene.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
      else materials.add(obj.material);
    }
  });
  for (const g of geometries) { try { g.dispose(); } catch { /* ignore */ } }
  for (const m of materials) disposeMaterial(m, new Set());
}

/**
 * Owns the WebGL renderer, the post-processing chain, and the current 3D scene:
 * animated showroom, track flythrough preview, or live race world.
 */
export class WorldView {
  constructor(canvas, initialGraphics) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTex = this.pmrem.fromScene(room, 0.04).texture;
    room.dispose?.();
    this.pmrem.dispose?.();

    this.mode = 'none';
    this.showroom = null;
    this.preview = null;
    this.race = null;
    this.raceBeat = null;
    this.raceActiveCheckpoint = -1;
    this.scene = null;
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1800);
    this.composer = null;
    this.bloomPass = null;
    this.bloomStrength = 0.55;
    this.bloomEnabled = true;
    this.effects = 'high';
    this.aa = true;
    this.pixelRatio = 1;
    this.envScale = 1;
    this.texAniso = 8;
    this.shadowsOn = true;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.graphics = initialGraphics || null;
    // Dynamic resolution (performance pass): with Render Resolution on AUTO, the 3D render scale
    // moves between 60% and 100% of the base pixel ratio to hold the frame rate. The UI is DOM,
    // so text and menus stay sharp at every scale.
    this.dynScale = 1;
    this.basePixelRatio = 1;
    this._dyn = { last: 0, ema: 0, sinceCheck: 0, lowFor: 0, highFor: 0 };

    this._dragging = false;
    this._lastX = 0;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'showroom') return;
      this._dragging = true; this._lastX = e.clientX;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging || this.mode !== 'showroom') return;
      const dx = e.clientX - this._lastX; this._lastX = e.clientX;
      this.showroom?.dragOrbit(dx);
    });
    const endDrag = () => { this._dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', () => this.resize());

    this._buildComposer();
    if (initialGraphics) this.applyGraphics(initialGraphics);
    this.resize();
  }

  _buildComposer() {
    const rt = new THREE.WebGLRenderTarget(8, 8, {
      type: THREE.HalfFloatType,
      samples: this.aa ? 4 : 0
    });
    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(this.pixelRatio);
    const renderPass = new RenderPass(this.scene || new THREE.Scene(), this.camera);
    composer.addPass(renderPass);
    const bloom = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), this.bloomStrength, 0.55, 0.72);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.renderPass = renderPass;
    this.bloomPass = bloom;
    this._applyBloom();
    this.resize();
  }

  _refreshComposer() {
    if (this.racePassRef) { /* no-op */ }
    if (this.composer) {
      // Remove old passes without disposing unrelated resources.
      while (this.composer.passes.length) this.composer.passes.pop();
    }
    this._buildComposer();
  }

  _applyBloom() {
    if (!this.bloomPass) return;
    this.bloomPass.enabled = this.bloomEnabled;
    this.bloomPass.strength = this.bloomStrength;
    this.bloomPass.radius = this.effects === 'medium' ? 0.4 : 0.55;
    this.bloomPass.threshold = 0.72;
  }

  _setBloom(strength) {
    this.bloomStrength = strength;
    this._applyBloom();
  }

  _basePixelRatio(g) {
    const dpr = window.devicePixelRatio || 1;
    if (g.resolution && g.resolution !== 'auto') {
      const target = parseInt(g.resolution, 10) || 1080;
      return Math.min(dpr, Math.max(0.55, target / Math.max(1, window.innerHeight)));
    }
    const cap = this.effects === 'high' ? 1.5 : this.effects === 'medium' ? 1.15 : 1.0;
    return Math.min(dpr, cap);
  }

  _dynamicAllowed() {
    const g = this.graphics;
    return !!g && (g.resolution || 'auto') === 'auto' && g.dynamicResolution !== false;
  }

  /** Re-apply the render scale (base pixel ratio × dynamic scale) to the renderer and composer. */
  _applyPixelRatio() {
    const scale = this._dynamicAllowed() ? this.dynScale : 1;
    this.pixelRatio = this.basePixelRatio * scale;
    const w = Math.max(1, this.w), h = Math.max(1, this.h);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(w, h);
    }
  }

  /**
   * Measure real frame time while a 3D race or preview is on screen and step the dynamic render
   * scale: down 15% after ~2.4 s below ~42 fps, up 10% after ~6 s above ~57 fps.
   */
  _updateDynamicResolution() {
    const now = performance.now();
    const d = this._dyn;
    if (d.last === 0) { d.last = now; return; }
    const frameMs = now - d.last;
    d.last = now;
    if (!this._dynamicAllowed() || (this.mode !== 'race' && this.mode !== 'preview')) {
      d.ema = 0; d.sinceCheck = 0; d.lowFor = 0; d.highFor = 0;
      return;
    }
    // Ignore stalls (tab switches, first-frame shader work) so one long frame cannot drop quality.
    if (document.visibilityState === 'hidden' || frameMs <= 0 || frameMs > 600) return;
    d.ema = d.ema ? d.ema * 0.9 + frameMs * 0.1 : frameMs;
    d.sinceCheck += frameMs;
    if (d.sinceCheck < 1200) return;
    const span = d.sinceCheck;
    d.sinceCheck = 0;
    if (d.ema > 24) { d.lowFor += span; d.highFor = 0; }
    else if (d.ema < 17.5) { d.highFor += span; d.lowFor = 0; }
    else { d.lowFor = 0; d.highFor = 0; }
    let next = this.dynScale;
    if (d.lowFor >= 2400 && this.dynScale > 0.6) { next = Math.max(0.6, this.dynScale - 0.15); d.lowFor = 0; d.highFor = 0; }
    else if (d.highFor >= 6000 && this.dynScale < 1) { next = Math.min(1, this.dynScale + 0.1); d.highFor = 0; d.lowFor = 0; }
    if (next !== this.dynScale) {
      this.dynScale = Math.round(next * 100) / 100;
      this._applyPixelRatio();
    }
  }

  getDynamicState() {
    return { allowed: this._dynamicAllowed(), scale: this.dynScale, emaMs: this._dyn.ema, pixelRatio: this.pixelRatio, basePixelRatio: this.basePixelRatio };
  }

  /** Apply graphics settings live. Safe to call repeatedly. */
  applyGraphics(g, force = false) {
    this.graphics = g;
    const prevAA = this.aa, prevFx = this.effects;
    this.aa = g.antialiasing !== false;
    this.effects = g.effects || 'high';
    this.shadowsOn = g.shadows !== 'off';
    this.envScale = g.reflections === 'low' ? 0.35 : g.reflections === 'medium' ? 0.68 : 1.0;
    this.texAniso = g.textures === 'low' ? 1 : g.textures === 'medium' ? 4 : Math.min(8, this.maxAnisotropy);
    this.basePixelRatio = this._basePixelRatio(g);
    this.pixelRatio = this.basePixelRatio * (this._dynamicAllowed() ? this.dynScale : 1);
    this.bloomEnabled = this.effects !== 'low';
    if (this.bloomPass) this.bloomPass.strength = this.bloomStrength;
    this.renderer.shadowMap.enabled = this.shadowsOn;
    if (this.composer) {
      if (force || prevAA !== this.aa || prevFx !== this.effects) {
        this._refreshComposer();
      }
      this.composer.setPixelRatio(this.pixelRatio);
    }
    this._applyBloom();
    this._applySceneQuality();
    this.resize();
  }

  setSettings(g) { this.applyGraphics(g); }

  _applySceneQuality() {
    this.renderer.shadowMap.enabled = this.shadowsOn;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.showroom) {
      if (this.showroom.keyLight) this.showroom.keyLight.castShadow = this.shadowsOn;
    }
    if (this.race?.world?.keyLight) {
      this.race.world.keyLight.castShadow = this.shadowsOn && this.effects !== 'low';
    }
    if (this.preview?.world?.keyLight) {
      this.preview.world.keyLight.castShadow = this.shadowsOn && this.effects !== 'low';
    }
    if (!this.scene) return;
    const mats = new Set();
    this.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
      else if (obj.material) mats.add(obj.material);
    });
    for (const mat of mats) {
      if (typeof mat.envMapIntensity === 'number') {
        if (mat.userData.baseEnv === undefined) mat.userData.baseEnv = mat.envMapIntensity;
        mat.envMapIntensity = mat.userData.baseEnv * this.envScale;
      }
      for (const key of ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap']) {
        const tex = mat[key];
        if (tex && tex.isTexture && !tex.userData?.keep) {
          if (tex.anisotropy !== this.texAniso) {
            tex.anisotropy = this.texAniso;
            // Anisotropy changes are picked up when the texture is next uploaded; flagging is cheap.
          }
        }
      }
    }
  }

  resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    const w = Math.max(1, this.w), h = Math.max(1, this.h);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    const cams = new Set([this.camera, this.showroom?.camera, this.preview?.camera, this.race?.camera]);
    for (const cam of cams) {
      if (cam) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
    }
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(w, h);
    }
  }

  _disposeActiveTrackScene() {
    if (this.preview) {
      disposeScene(this.preview.scene);
      this.preview = null;
    }
    if (this.race) {
      disposeScene(this.race.scene);
      this.race = null;
    }
  }

  _activate(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    if (this.composer) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    }
    this._applySceneQuality();
    this.resize();
  }

  showShowroom(vehicleView, mode = 'menu') {
    this._disposeActiveTrackScene();
    if (!this.showroom) {
      this.showroom = new Showroom({ mode });
      this.showroom.scene.environment = this.envTex;
    }
    this.mode = 'showroom';
    this.showroom.setMode(mode);
    this.showroom.setVehicle(vehicleView);
    this._activate(this.showroom.scene, this.showroom.camera);
    this._setBloom(0.58);
    this.resize();
  }

  showTrackPreview(trackDef, vehicleView) {
    this._disposeActiveTrackScene();
    const theme = TRACK_THEMES[trackDef.theme] || TRACK_THEMES.metropolis;
    const world = buildTrackWorld(trackDef, {
      preview: true,
      quality: this.effects === 'low' ? 'low' : 'high',
      shadows: this.shadowsOn && this.effects !== 'low'
    });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.skyBottom);
    scene.fog = world.fog;
    scene.environment = this.envTex;
    scene.add(world.group);
    const camera = new THREE.PerspectiveCamera(54, this.w / this.h, 0.1, 1900);
    const geo = world.geo;
    const car = createVehicleMesh(vehicleView);
    scene.add(car);
    const traffic = [
      { mesh: createTrafficCar(0x9aa6b4), offset: 0.05, lateral: -4.0, phase: 0.2 },
      { mesh: createTrafficCar(0x2a3140), offset: 0.5, lateral: 4.4, phase: 1.8 }
    ];
    traffic.forEach((t) => scene.add(t.mesh));
    this.preview = { scene, world, camera, car, traffic, progress: 0.972, time: 0, first: true };
    this.mode = 'preview';
    this._activate(scene, camera);
    this._setBloom((theme.bloom || 0.5) * 0.82);
    // Place everything correctly before the first render.
    this._updatePreview(0.016, 0);
  }

  _updatePreview(dt, t) {
    const p = this.preview;
    if (!p) return;
    const geo = p.world.geo;
    const speed = Math.max(24, geo.length * 0.033);
    p.progress = (p.progress + (dt * speed) / geo.length) % 1;
    const drive = (mesh, progress, lateral, extraYaw = 0) => {
      const info = pointOnTrack(geo, progress, lateral, 0.035);
      mesh.position.copy(info.pos);
      mesh.rotation.y = info.heading + extraYaw;
    };
    drive(p.car, p.progress, Math.sin(p.progress * Math.PI * 10) * 1.15);
    p.car.userData.update?.({ steer: Math.sin(p.progress * Math.PI * 14) * 0.12, speed, brake: 0, drifting: false }, dt);
    for (const tr of p.traffic) {
      drive(tr.mesh, p.progress + tr.offset, tr.lateral, 0);
    }
    const behind = pointOnTrack(geo, p.progress - Math.min(0.026, 15 / geo.length), 2.8 * Math.sin(t * 0.19), 3.5 + Math.sin(t * 0.3) * 0.25);
    const look = pointOnTrack(geo, p.progress + Math.min(0.04, 26 / geo.length), 0, 1.0);
    if (p.first) {
      p.camera.position.copy(behind.pos);
      p.first = false;
    } else {
      const k = 1 - Math.exp(-3.2 * dt);
      p.camera.position.lerp(behind.pos, k);
    }
    p.camera.lookAt(look.pos);
    p.camera.fov = 53 + Math.sin(t * 0.27) * 2.2;
    p.camera.updateProjectionMatrix();
    p.world.keyLight.position.copy(p.car.position).add(new THREE.Vector3(24, 34, 16));
    p.world.keyTarget.position.copy(p.car.position);
    p.world.skyMesh.position.copy(p.camera.position);
    p.world.update(dt, t, null, -1);
  }

  prepareRace({ trackDef, vehicleView, ghostSamples, graphics, background = false }) {
    this._disposeActiveTrackScene();
    const theme = TRACK_THEMES[trackDef.theme] || TRACK_THEMES.metropolis;
    const g = graphics || this.graphics || { effects: 'high', shadows: 'high' };
    const world = buildTrackWorld(trackDef, {
      preview: false,
      quality: g.effects === 'low' ? 'low' : 'high',
      shadows: g.shadows !== 'off' && g.effects !== 'low'
    });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.skyBottom);
    scene.fog = world.fog;
    scene.environment = this.envTex;
    scene.add(world.group);
    const car = createVehicleMesh(vehicleView);
    car.position.set(0, 0, 0);
    scene.add(car);
    let ghost = null;
    if (ghostSamples && ghostSamples.length) {
      ghost = createVehicleMesh(vehicleView, { ghost: true });
      ghost.visible = false;
      scene.add(ghost);
    }
    const camera = new THREE.PerspectiveCamera(64, this.w / this.h, 0.08, 1900);
    camera.position.set(10, 4, -8);
    this.race = { scene, world, car, ghost, camera, bloom: theme.bloom || 0.55 };
    this.raceBeat = null;
    this.raceShow = null;
    this.raceActiveCheckpoint = -1;
    // Background build (story preload): the race is ready but stays off screen until presentPreparedRace().
    if (background) return this.race;
    this.mode = 'race';
    this._activate(scene, camera);
    this._setBloom(this.race.bloom);
    return this.race;
  }

  /** Show the race that prepareRace({ background: true }) built off screen. */
  presentPreparedRace() {
    const race = this.race;
    if (!race) return false;
    this.raceBeat = null;
    this.raceShow = null;
    this.raceActiveCheckpoint = -1;
    this.mode = 'race';
    this._activate(race.scene, race.camera);
    this._setBloom(race.bloom);
    return true;
  }

  /** Compile the off-screen race materials now, so the cut to it does not stall on shader work. */
  warmupPreparedRace() {
    const race = this.race;
    if (!race || this.mode === 'race') return;
    try { this.renderer.compile(race.scene, race.camera); } catch { /* ignore */ }
  }

  setRaceState({ beatState = null, activeCheckpoint = -1, show = null } = {}) {
    this.raceBeat = beatState;
    this.raceShow = show;
    this.raceActiveCheckpoint = activeCheckpoint;
  }

  update(dt, orbitInput = 0) {
    this._updateDynamicResolution();
    const t = performance.now() / 1000;
    if (this.mode === 'showroom' && this.showroom) {
      this.showroom.update(dt, orbitInput);
    } else if (this.mode === 'preview' && this.preview) {
      this._updatePreview(dt, t);
    } else if (this.mode === 'race' && this.race) {
      const { world, camera, car } = this.race;
      world.keyLight.position.copy(car.position).add(new THREE.Vector3(24, 34, 16));
      world.keyTarget.position.copy(car.position);
      world.skyMesh.position.copy(camera.position);
      world.update(dt, t, this.raceBeat, this.raceActiveCheckpoint, this.raceShow);
    }
    if (this.scene && this.camera) {
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);
    }
  }
}
