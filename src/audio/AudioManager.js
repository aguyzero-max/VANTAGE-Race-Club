// Supplied music, SFX and engine loops are preloaded once at boot (fetch + decode) and
// played from AudioBuffers, which lets the title intro -> transition -> main theme chain run
// with no gaps. Tyres, wind, ambience, fallback music and unsupplied SFX are synthesised
// with the Web Audio API.
// Buses: master -> music / engine / environment / UI. Every bus follows the saved settings.

// Engine voices. Combustion profiles play a pair of recorded loops (low-rpm and high-rpm,
// cut from CC0 recordings of real cars; see ENGINE_LOOPS in data/audio.js). Playback rate,
// the crossfade between the two loops and the lowpass filter follow RPM, throttle and
// speed, while the two synthesised oscillators stay underneath as a low sub layer. Without
// the recordings, or for the EV profile (no recording), the oscillators alone give the
// original synthetic voice.
//   f / g     oscillator pitch scale / level scale
//   loRate    [min, max] playback rate of the low-rpm loop from idle to redline
//   hiRate    [min, max] playback rate of the high-rpm loop
//   hiMix     RPM range (0..1) over which the high-rpm loop fades in
//   level     loudness scale of the recorded layers
const ENGINE_PROFILES = {
  inline4:       { f: 1.0,  g: 0.92, sub: 'sawtooth',  timbre: 'square',   loRate: [0.72, 1.28], hiRate: [0.74, 1.50], hiMix: [0.36, 0.68], level: 0.62 },
  flat6:         { f: 1.28, g: 0.9,  sub: 'sawtooth',  timbre: 'triangle', loRate: [0.72, 1.30], hiRate: [0.76, 1.52], hiMix: [0.36, 0.68], level: 0.60 },
  v8:            { f: 0.82, g: 1.08, sub: 'sawtooth',  timbre: 'square',   loRate: [0.72, 1.25], hiRate: [0.74, 1.50], hiMix: [0.34, 0.66], level: 0.68 },
  v8_high:       { f: 1.38, g: 1.0,  sub: 'sawtooth',  timbre: 'sawtooth', loRate: [0.74, 1.32], hiRate: [0.78, 1.58], hiMix: [0.38, 0.70], level: 0.64 },
  v12:           { f: 1.72, g: 1.0,  sub: 'sawtooth',  timbre: 'triangle', loRate: [0.74, 1.32], hiRate: [0.78, 1.60], hiMix: [0.38, 0.70], level: 0.62 },
  inline4_turbo: { f: 1.14, g: 0.95, sub: 'square',    timbre: 'sawtooth', loRate: [0.72, 1.28], hiRate: [0.74, 1.50], hiMix: [0.36, 0.68], level: 0.60 },
  ev:            { f: 2.35, g: 0.34, sub: 'triangle',  timbre: 'sine' }
};

const MIDI = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Seconds of equal-power overlap at every supplied-music hand-over (track to track and loop
// wrap). Kept to 10 ms so each track plays to its natural end and the next pass starts at
// once, with only the file's own short tail blended under the incoming start.
const MENU_SEAM = 0.01;

export class AudioManager {
  // Menu, reward and UI effects play the same every time (no random pitch or level shift).
  // Every other supplied effect (collision, checkpoint, go, ghost, beat...) gets a small variation.
  static CLEAN_SFX = new Set([
    'move', 'confirm', 'back', 'tab', 'lock', 'error', 'tick', 'scrollmoveclick', 'important', 'message',
    'finish', 'achievement', 'champion', 'medal', 'cash', 'positive', 'unlock', 'rareUnlock', 'buy'
  ]);

  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.55, engine: 0.7, environment: 0.55, ui: 0.7 };
    this.music = null;
    this.engineOn = false;
    this.engineProfile = 'inline4';
    this.rallyEl = null; // legacy HTMLAudio path is no longer used; supplied tracks play from decoded buffers
    this.rallyMode = null;
    this.rallyError = '';
    this.rallyNode = null;
    this.rallySource = null;
    this._rallyBuf = null;
    this._rallyGain = null;
    this._rallySource = null;
    this._rallyPaused = true;
    this._rallyOffset = 0;
    this._rallyStartCtx = 0;
    this._rallyEnded = false;
    this._engineNodes = null;
    this._engineSamples = null;
    this._noise = null;
    this._lastSfx = {};

    // Preloaded decoded audio. Key -> AudioBuffer.
    // Keys: menu.titleintro, menu.introtransition, menu.titlemain, room.<room>,
    //       rally.<trackId>, sfx.<name>.
    this.buffers = new Map();
    this.preloadState = { total: 0, loaded: 0, failed: 0, done: false, missing: [] };
    this.preloadPromise = Promise.resolve(this.preloadState);

    // Supplied menu / room music state.
    this._synthGain = null;      // procedural music sub-bus (so it can fade independently of rally audio)
    this._menuGain = null;       // gain node for the current decoded menu chain
    this._menuSources = [];      // every scheduled source in the current chain
    this._menuPasses = [];       // active and queued passes: { src, gain, start, end }
    this._menuPlan = null;       // what the keeper schedules next: { phase, intro, trans, main, loop }
    this._menuCursor = 0;        // start time (context clock) of the next pass
    this._menuKeeper = null;     // timer that keeps upcoming passes queued ahead of the clock
    this._menuFadeCurves = null; // cached equal-power fade curves
    this._titleIntroSource = null;
    this._titleLoopStart = 0;
    this._titleMainStart = 0;
    this._titleState = 'idle';   // idle | introLoop | chaining | mainLoop
    this._chainInfo = null;      // scheduled times (context clock) for the title intro chain
    this._musicToken = 0;
    this._fadeToken = 0;

    // Supplied sound effects: per-name loudness balance and the currently playing instance.
    this.sfxGain = new Map();
    this._activeSfx = new Map();
  }

  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      // Master safety limiter (audio-design): keeps summed peaks around -3 dBFS so stacked
      // effects and music never clip. The mix itself sits below it.
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -3;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.002;
      this.limiter.release.value = 0.12;
      this.master.connect(this.limiter);
      this.limiter.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.engineBus = ctx.createGain();
      this.envBus = ctx.createGain();
      this.uiBus = ctx.createGain();
      this._synthGain = ctx.createGain();
      this._synthGain.gain.value = 1;
      this._synthGain.connect(this.musicBus);
      this.musicBus.connect(this.master);
      this.engineBus.connect(this.master);
      this.envBus.connect(this.master);
      this.uiBus.connect(this.master);
      this.applyVolumes();
      this._buildNoise();
      this._buildEngine();
      return true;
    } catch (err) {
      console.warn('[VANTAGE] Web Audio is not available.', err);
      this.ctx = null;
      return false;
    }
  }

  async unlock() {
    if (!this.ensure()) return false;
    try { if (this.ctx.state === 'suspended') await this.ctx.resume(); } catch { /* ignore */ }
    return this.ctx.state === 'running';
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = this.vol;
    // Slider-to-gain curve (audio-design): a 0..1 slider maps to gain^1.7, so the audible
    // change spreads over the whole travel instead of bunching up at the bottom. 0 is true silence.
    const curve = (x) => {
      const n = Math.max(0, Math.min(1, Number(x) || 0));
      return n <= 0 ? 0 : Math.pow(n, 1.7);
    };
    const set = (node, value) => node.gain.setTargetAtTime(Math.max(0.0001, value), t, 0.03);
    set(this.master, curve(v.master));
    set(this.musicBus, curve(v.music));
    set(this.engineBus, curve(v.engine));
    set(this.envBus, curve(v.environment));
    set(this.uiBus, curve(v.ui));
  }

  setVolumes(audioSettings) {
    this.vol = { ...this.vol, ...audioSettings };
    this.applyVolumes();
  }

  _buildNoise() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2 + white * 0.25;
    }
    this._noise = buf;
  }

  _noiseSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    return src;
  }

  _buildEngine() {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.engineBus);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 1.2;
    filter.connect(out);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    const g1 = ctx.createGain(); g1.gain.value = 0.6;
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    osc1.connect(g1).connect(filter);
    osc2.connect(g2).connect(filter);
    osc1.start(); osc2.start();

    // Recorded engine layers: low-rpm and high-rpm loop gains -> lowpass -> engine bus.
    const sampleFilter = ctx.createBiquadFilter();
    sampleFilter.type = 'lowpass';
    sampleFilter.frequency.value = 3200;
    sampleFilter.Q.value = 0.7;
    const sampleGain = ctx.createGain();
    sampleGain.gain.value = 0;
    sampleFilter.connect(sampleGain).connect(this.engineBus);

    // Tire scrub / road hum.
    const tireSrc = this._noiseSource();
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass'; tireFilter.frequency.value = 1100; tireFilter.Q.value = 1.1;
    const tireGain = ctx.createGain(); tireGain.gain.value = 0;
    tireSrc.connect(tireFilter).connect(tireGain).connect(this.envBus);
    tireSrc.start();

    // Wind rush.
    const windSrc = this._noiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'highpass'; windFilter.frequency.value = 900;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(windFilter).connect(windGain).connect(this.envBus);
    windSrc.start();

    // Environmental ambience bed.
    const ambSrc = this._noiseSource();
    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = 'lowpass'; ambFilter.frequency.value = 280; ambFilter.Q.value = 0.4;
    const ambGain = ctx.createGain(); ambGain.gain.value = 0;
    ambSrc.connect(ambFilter).connect(ambGain).connect(this.envBus);
    ambSrc.start();

    this._engineNodes = { out, filter, osc1, osc2, g1, g2, sampleFilter, sampleGain, tireGain, tireFilter, windGain, windFilter, ambGain, ambFilter };
  }

  startEngine(profile = 'inline4') {
    if (!this.ensure()) return;
    this.engineProfile = ENGINE_PROFILES[profile] ? profile : 'inline4';
    this.engineOn = true;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const want = this.engineProfile;
    if (!this._startEngineSamples(want) && !this.preloadState.done) {
      // Engine loops are still loading: attach them to the running engine once preload ends.
      this._afterPreload(() => { if (this.engineOn && this.engineProfile === want) this._startEngineSamples(want); });
    }
  }

  /** Create looping sources for the profile's recorded low- and high-rpm loops, if loaded. */
  _startEngineSamples(profile) {
    const ctx = this.ctx;
    const n = this._engineNodes;
    if (!ctx || !n || !ENGINE_PROFILES[profile]?.loRate) return false;
    const low = this.buffers.get(`engine.${profile}.low`);
    const high = this.buffers.get(`engine.${profile}.high`);
    if (!low && !high) return false;
    this._dropEngineSamples();
    const layer = (buffer) => {
      if (!buffer) return null;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(n.sampleFilter);
      try { src.start(); } catch { return null; }
      return { src, gain };
    };
    this._engineSamples = { profile, low: layer(low), high: layer(high) };
    return true;
  }

  _dropEngineSamples() {
    const s = this._engineSamples;
    this._engineSamples = null;
    if (!s) return;
    for (const l of [s.low, s.high]) {
      if (!l) continue;
      try { l.src.onended = null; l.src.stop(); } catch { /* ignore */ }
      try { l.src.disconnect(); l.gain.disconnect(); } catch { /* ignore */ }
    }
  }

  stopEngine() {
    this.engineOn = false;
    const s = this._engineSamples;
    this._engineSamples = null;
    if (!s || !this.ctx) return;
    // Fade the recorded loops out before stopping them so the cut is click-free.
    const t = this.ctx.currentTime;
    for (const l of [s.low, s.high]) {
      if (!l) continue;
      try { l.gain.gain.setTargetAtTime(0, t, 0.03); l.src.stop(t + 0.15); } catch { /* ignore */ }
    }
    if (this._engineNodes) { try { this._engineNodes.sampleGain.gain.setTargetAtTime(0, t, 0.04); } catch { /* ignore */ } }
  }

  updateVehicle(state) {
    if (!this.ctx || !this._engineNodes) return;
    const n = this._engineNodes;
    const t = this.ctx.currentTime;
    const p = ENGINE_PROFILES[this.engineProfile] || ENGINE_PROFILES.inline4;
    const on = this.engineOn;
    const ratio = Math.max(0, Math.min(1, state.speedRatio || 0));
    const rpm = Math.max(0.08, Math.min(1, state.rpm || 0.12));
    const throttle = on ? Math.max(0, Math.min(1, state.throttle || 0)) : 0;
    const kmh = Math.max(0, state.speedKmh || 0);
    const slip = Math.max(0, state.slip || 0);
    const drifting = !!state.drifting;
    const s = this._engineSamples;
    const sampled = !!(s && (s.low || s.high));
    const freq = (36 + rpm * 152 + kmh * 0.26) * p.f;
    n.osc1.type = p.sub;
    n.osc2.type = p.timbre;
    n.osc1.frequency.setTargetAtTime(freq, t, 0.035);
    n.osc2.frequency.setTargetAtTime(freq * 1.502, t, 0.035);
    // With recordings loaded the oscillators become a low sub layer under the loops.
    n.filter.frequency.setTargetAtTime((sampled ? 300 + throttle * 950 + rpm * 750 : 420 + throttle * 1500 + rpm * 1300) + kmh * 3.2, t, 0.05);
    n.g1.gain.setTargetAtTime(sampled ? 0.3 : 0.6, t, 0.05);
    n.g2.gain.setTargetAtTime(this.engineProfile === 'ev' ? 0.08 : (sampled ? 0.07 : 0.22), t, 0.05);
    const engGain = on ? (0.024 + throttle * 0.055 + rpm * 0.018) * p.g : 0;
    n.out.gain.setTargetAtTime(engGain * (sampled ? 0.5 : 1), t, 0.07);
    if (sampled) {
      // Recorded loops: playback rate climbs with RPM and the high-rpm loop fades in over
      // the profile's hiMix window (equal-power crossfade). The lowpass opens with throttle.
      const hiMix = Math.max(0, Math.min(1, (rpm - p.hiMix[0]) / (p.hiMix[1] - p.hiMix[0])));
      const hiAmt = Math.sin(hiMix * Math.PI * 0.5);
      const loAmt = Math.cos(hiMix * Math.PI * 0.5);
      if (s.low) {
        s.low.src.playbackRate.setTargetAtTime(p.loRate[0] + (p.loRate[1] - p.loRate[0]) * rpm, t, 0.06);
        s.low.gain.gain.setTargetAtTime(on ? (s.high ? loAmt : 1) : 0, t, 0.05);
      }
      if (s.high) {
        s.high.src.playbackRate.setTargetAtTime(p.hiRate[0] + (p.hiRate[1] - p.hiRate[0]) * rpm, t, 0.06);
        s.high.gain.gain.setTargetAtTime(on ? (s.low ? hiAmt : 1) : 0, t, 0.05);
      }
      n.sampleFilter.frequency.setTargetAtTime(520 + throttle * 5200 + rpm * 3800 + kmh * 5, t, 0.05);
      n.sampleGain.gain.setTargetAtTime(on ? (0.07 + throttle * 0.22 + rpm * 0.10) * (p.level || 0.6) : 0, t, 0.07);
    } else {
      n.sampleGain.gain.setTargetAtTime(0, t, 0.07);
    }
    n.tireFilter.frequency.setTargetAtTime(950 + slip * 600 + ratio * 420, t, 0.06);
    const tireGain = on ? (drifting ? Math.min(0.15, 0.045 + slip * 0.2) : 0.008 * ratio) : 0;
    n.tireGain.gain.setTargetAtTime(tireGain, t, 0.06);
    n.windGain.gain.setTargetAtTime(on ? 0.005 + 0.065 * ratio * ratio : 0, t, 0.1);
    n.ambGain.gain.setTargetAtTime(on ? 0.022 : 0, t, 0.2);
  }

  updateAmbient(theme = 'metropolis', active = true) {
    if (!this.ctx || !this._engineNodes) return;
    const freq = { metropolis: 260, coastline: 620, industrial: 180, mountain: 430, future: 240 }[theme] || 300;
    const t = this.ctx.currentTime;
    this._engineNodes.ambFilter.frequency.setTargetAtTime(freq, t, 0.3);
    this._engineNodes.ambGain.gain.setTargetAtTime(active ? 0.026 : 0, t, 0.4);
  }

  stopAllRaceAudio() {
    this.stopEngine();
    this.stopRally();
  }

  // ---------------------------------------------------------------------------------------
  // One-shot UI and race sound effects
  // ---------------------------------------------------------------------------------------
  _tone({ freq, endFreq, dur = 0.1, type = 'sine', gain = 0.12, when = 0, dest = null, attack = 0.006, release = 0.04, detune = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    osc.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.setValueAtTime(Math.max(0.0002, gain), t + Math.max(attack, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    osc.connect(g).connect(dest || this.uiBus);
    osc.start(t);
    osc.stop(t + dur + release + 0.03);
  }

  _noiseBurst({ dur = 0.08, gain = 0.08, when = 0, freq = 1200, type = 'highpass', q = 0.8, dest = null }) {
    if (!this.ctx || !this._noise) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this._noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(dest || this.uiBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  /** Play a preloaded supplied SFX through the UI bus, replacing any earlier instance of the same name. */
  _playSfxSample(name) {
    const sample = this.buffers.get(`sfx.${name}`);
    if (!sample || !this.ctx) return false;
    try {
      const prev = this._activeSfx.get(name);
      if (prev) {
        this._activeSfx.delete(name);
        try { prev.onended = null; prev.stop(); } catch { /* ignore */ }
        try { prev.disconnect(); } catch { /* ignore */ }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = sample;
      // Small pitch and level variation on repeated world / race effects so the same clip does
      // not machine-gun. Menu and UI clicks stay exact.
      if (!AudioManager.CLEAN_SFX.has(name)) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.04;
      }
      const gain = this.ctx.createGain();
      let level = this.sfxGain.get(`sfx.${name}`) ?? 1;
      if (!AudioManager.CLEAN_SFX.has(name)) level *= 1 + (Math.random() * 2 - 1) * 0.07;
      gain.gain.value = level;
      src.connect(gain).connect(this.uiBus);
      src.onended = () => { if (this._activeSfx.get(name) === src) this._activeSfx.delete(name); };
      this._activeSfx.set(name, src);
      src.start();
      return true;
    } catch { return false; }
  }

  sfx(name) {
    if (!this.ctx || !this.ctx.state) return;
    const now = performance.now();
    if (now - (this._lastSfx[name] || 0) < 24) return;
    this._lastSfx[name] = now;
    const D = this.uiBus;
    // A supplied, preloaded sound effect replaces the synthesised fallback for that name.
    if (this._playSfxSample(name)) return;
    switch (name) {
      case 'move':
        this._tone({ freq: 680, endFreq: 780, dur: 0.035, gain: 0.055, type: 'triangle', dest: D });
        break;
      case 'confirm':
        this._tone({ freq: 520, endFreq: 660, dur: 0.06, gain: 0.085, type: 'triangle', dest: D });
        this._tone({ freq: 780, endFreq: 1040, dur: 0.09, gain: 0.085, type: 'sine', when: 0.055, dest: D });
        break;
      case 'back':
        this._tone({ freq: 430, endFreq: 270, dur: 0.1, gain: 0.075, type: 'triangle', dest: D });
        break;
      case 'tab':
        this._noiseBurst({ dur: 0.06, gain: 0.035, freq: 2400, dest: D });
        this._tone({ freq: 620, endFreq: 880, dur: 0.05, gain: 0.05, type: 'sine', dest: D });
        break;
      case 'lock':
      case 'error':
        this._tone({ freq: 170, endFreq: 130, dur: 0.1, gain: 0.11, type: 'square', dest: D });
        this._tone({ freq: 140, endFreq: 110, dur: 0.1, gain: 0.09, type: 'square', when: 0.11, dest: D });
        break;
      case 'countdown':
        this._tone({ freq: 440, dur: 0.13, gain: 0.16, type: 'sine', dest: D });
        this._tone({ freq: 880, dur: 0.06, gain: 0.035, type: 'triangle', dest: D });
        break;
      case 'go':
        this._tone({ freq: 880, endFreq: 920, dur: 0.3, gain: 0.18, type: 'sine', dest: D });
        this._tone({ freq: 1320, dur: 0.26, gain: 0.08, type: 'triangle', dest: D });
        break;
      case 'finish':
        [0, 4, 7, 12].forEach((n, i) => this._tone({ freq: MIDI(64 + n), dur: 0.24, gain: 0.11, type: 'triangle', when: i * 0.09, dest: D }));
        break;
      case 'medal':
        [0, 5, 9, 12, 17].forEach((n, i) => this._tone({ freq: MIDI(67 + n), dur: 0.3, gain: 0.1, type: 'triangle', when: i * 0.075, dest: D }));
        this._noiseBurst({ dur: 0.25, gain: 0.035, freq: 5200, when: 0.2, dest: D });
        break;
      case 'cash':
        this._tone({ freq: 1320, dur: 0.14, gain: 0.07, type: 'sine', dest: D });
        this._tone({ freq: 1760, dur: 0.2, gain: 0.06, type: 'sine', when: 0.07, dest: D });
        break;
      case 'checkpoint':
        this._tone({ freq: 720, dur: 0.07, gain: 0.08, type: 'sine', dest: D });
        this._tone({ freq: 1080, dur: 0.1, gain: 0.07, type: 'sine', when: 0.06, dest: D });
        break;
      case 'collision':
        this._noiseBurst({ dur: 0.16, gain: 0.16, freq: 420, type: 'lowpass', dest: D });
        this._tone({ freq: 90, endFreq: 45, dur: 0.18, gain: 0.15, type: 'square', dest: D });
        break;
      case 'upgrade':
        this._tone({ freq: 220, endFreq: 660, dur: 0.18, gain: 0.08, type: 'sawtooth', dest: D });
        this._tone({ freq: 880, dur: 0.2, gain: 0.08, type: 'triangle', when: 0.16, dest: D });
        break;
      case 'beat':
        this._tone({ freq: 900, dur: 0.025, gain: 0.035, type: 'triangle', dest: D });
        break;
      case 'beatAccent':
        this._tone({ freq: 1320, dur: 0.04, gain: 0.06, type: 'triangle', dest: D });
        this._noiseBurst({ dur: 0.035, gain: 0.025, freq: 3800, dest: D });
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------------------
  // Preloading: fetch and decode every listed file once at boot
  // ---------------------------------------------------------------------------------------
  /**
   * Fetch and decode every audio entry. Missing or undecodable files are skipped without
   * blocking the game; they are listed in preloadState.missing so callers can fall back.
   * @param {{id:string, urls:string[], group?:string}[]} entries
   */
  preload(entries = []) {
    const list = (entries || []).map((e) => ({
      id: e.id,
      urls: Array.from(new Set(e.urls || (e.url ? [e.url] : []))).filter(Boolean),
      group: e.group || 'audio',
      gain: e.gain
    })).filter((e) => e.id && e.urls.length);
    const total = list.length;
    this.preloadState = { total, loaded: 0, failed: 0, done: total === 0, missing: [] };
    this.buffers = new Map();
    this.sfxGain = new Map();
    const gainById = new Map(list.map((e) => [e.id, Number.isFinite(Number(e.gain)) ? Number(e.gain) : 1]));
    if (!total) { this.preloadPromise = Promise.resolve(this.preloadState); return this.preloadPromise; }
    if (!this.ensure()) {
      this.preloadState.done = true;
      this.preloadState.failed = total;
      this.preloadState.missing = list.map((e) => e.id);
      this.preloadPromise = Promise.resolve(this.preloadState);
      return this.preloadPromise;
    }
    const ctx = this.ctx;
    const decode = (data) => new Promise((resolve, reject) => {
      let done = false;
      const ok = (buf) => { if (!done) { done = true; resolve(buf); } };
      const fail = (err) => { if (!done) { done = true; reject(err || new Error('decode failed')); } };
      try {
        const maybe = ctx.decodeAudioData(data, ok, fail);
        if (maybe && typeof maybe.then === 'function') maybe.then(ok, fail);
      } catch (err) { fail(err); }
    });
    const jobs = list.map(async (entry) => {
      for (const url of entry.urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const arr = await res.arrayBuffer();
          if (!arr || !arr.byteLength) throw new Error('Empty audio file');
          const buf = await decode(arr);
          if (!buf || !buf.duration) throw new Error('Empty audio buffer');
          this.buffers.set(entry.id, buf);
          if (entry.group === 'sfx') this.sfxGain.set(entry.id, gainById.get(entry.id) ?? 1);
          this.preloadState.loaded++;
          return true;
        } catch { /* try the next candidate path, then mark as missing */ }
      }
      this.preloadState.failed++;
      this.preloadState.missing.push(entry.id);
      return false;
    });
    this.preloadPromise = Promise.all(jobs).then(() => {
      this.preloadState.done = true;
      return this.preloadState;
    });
    return this.preloadPromise;
  }

  _afterPreload(fn) {
    if (this.preloadState.done) { fn(); return; }
    this.preloadPromise.then(() => fn()).catch(() => fn());
  }

  // ---------------------------------------------------------------------------------------
  // Supplied menu / room music (decoded buffers, gapless scheduling on the audio clock)
  // ---------------------------------------------------------------------------------------
  _claimMusic() {
    this._musicToken++;
    this._fadeToken++;
    return this._musicToken;
  }

  _hardStopSynth() {
    if (this.music?.timer) { clearInterval(this.music.timer); this.music.timer = null; }
    if (this._synthGain && this.ctx) {
      try {
        this._synthGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this._synthGain.gain.setValueAtTime(1, this.ctx.currentTime);
      } catch { /* ignore */ }
    }
  }

  _hardStopMenuChain() {
    if (this._menuKeeper) { clearInterval(this._menuKeeper); this._menuKeeper = null; }
    this._menuPlan = null;
    const passes = this._menuPasses;
    const gain = this._menuGain;
    this._menuPasses = [];
    this._menuSources = [];
    this._menuGain = null;
    this._titleIntroSource = null;
    this._titleState = 'idle';
    for (const pass of passes) {
      try { pass.src.onended = null; pass.src.stop(); } catch { /* ignore */ }
      try { pass.src.disconnect(); } catch { /* ignore */ }
      try { pass.gain.disconnect(); } catch { /* ignore */ }
    }
    if (gain) { try { gain.disconnect(); } catch { /* ignore */ } }
  }

  _newMenuChain() {
    this._hardStopMenuChain();
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 1;
    g.connect(this.musicBus);
    this._menuGain = g;
    return g;
  }

  _fadeInMenuGain(gainNode, seconds = 0.35, at = null) {
    if (!gainNode || !this.ctx) return;
    const t = this.ctx.currentTime;
    const when = at == null ? t + 0.05 : Math.max(t, at);
    try {
      gainNode.gain.cancelScheduledValues(t);
      gainNode.gain.setValueAtTime(0.0001, when);
      gainNode.gain.linearRampToValueAtTime(1, when + seconds);
    } catch { /* ignore */ }
  }

  // ---- Seam-free menu playback -----------------------------------------------------------
  // Each track plays as a "pass" with an equal-power fade-in and fade-out of up to MENU_SEAM
  // seconds. The next pass starts just before the previous one ends, so the outgoing tail
  // (including the fade to silence in the file) blends under the incoming start. This applies
  // to the title intro loop, intro -> transition -> main, the main theme loop and room loops.

  _menuSeam(buffer) {
    return Math.min(MENU_SEAM, Math.max(0.005, buffer.duration / 4));
  }

  _menuCurves() {
    if (!this._menuFadeCurves) {
      const n = 64;
      const fin = new Float32Array(n);
      const fout = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = (i / (n - 1)) * Math.PI / 2;
        fin[i] = Math.sin(a);
        fout[i] = Math.cos(a);
      }
      this._menuFadeCurves = { fin, fout };
    }
    return this._menuFadeCurves;
  }

  _startMenuKeeper() {
    if (this._menuKeeper) return;
    this._menuKeeper = setInterval(() => this._pumpMenu(), 200);
  }

  _pumpMenu() {
    if (!this.ctx || !this._menuPlan) return;
    // Keep a few passes queued. Passes queued beyond an early hand-off are cancelled there.
    let guard = 0;
    while (this._menuPlan && this._menuCursor < this.ctx.currentTime + 4.0 && guard++ < 6) {
      if (!this._scheduleNextMenuPass()) break;
    }
  }

  /** Queue one pass of `buffer` at the menu cursor with equal-power fades at both ends. */
  _scheduleMenuPass(buffer, { fadeIn = null } = {}) {
    const ctx = this.ctx;
    const D = buffer.duration;
    const fOut = this._menuSeam(buffer);
    const fIn = Math.min(fadeIn == null ? fOut : fadeIn, Math.max(0.005, D - fOut - 0.01));
    const start = this._menuCursor;
    const outAt = start + D - fOut;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const { fin, fout } = this._menuCurves();
    try {
      gain.gain.setValueCurveAtTime(fin, start, fIn);
      gain.gain.setValueAtTime(1, outAt);
      gain.gain.setValueCurveAtTime(fout, outAt, fOut);
    } catch { gain.gain.value = 1; }
    src.connect(gain).connect(this._menuGain);
    src.start(start, 0);
    const pass = { src, gain, start, end: start + D };
    src.onended = () => this._dropMenuPass(pass);
    this._menuPasses.push(pass);
    this._menuCursor = outAt;
    return pass;
  }

  _scheduleNextMenuPass() {
    const plan = this._menuPlan;
    if (!plan) return false;
    if (plan.phase === 'intro') {
      if (plan.intro) { this._scheduleMenuPass(plan.intro); return true; }
      plan.phase = plan.trans ? 'trans' : plan.main ? 'main' : 'done';
    }
    if (plan.phase === 'trans') {
      plan.phase = 'main';
      if (plan.trans) { this._scheduleMenuPass(plan.trans); return true; }
    }
    if (plan.phase === 'main') {
      if (plan.main) { this._scheduleMenuPass(plan.main); return true; }
      plan.phase = 'done';
    }
    if (plan.phase === 'loop') {
      if (plan.loop) { this._scheduleMenuPass(plan.loop); return true; }
      plan.phase = 'done';
    }
    this._menuPlan = null;
    return false;
  }

  _dropMenuPass(pass) {
    const i = this._menuPasses.indexOf(pass);
    if (i >= 0) this._menuPasses.splice(i, 1);
    try { pass.src.onended = null; } catch { /* ignore */ }
    try { pass.src.disconnect(); } catch { /* ignore */ }
    try { pass.gain.disconnect(); } catch { /* ignore */ }
  }

  /** Remove a queued pass before it starts (used when the intro hands off to the transition). */
  _cancelMenuPass(pass) {
    const i = this._menuPasses.indexOf(pass);
    if (i >= 0) this._menuPasses.splice(i, 1);
    try { pass.src.onended = null; } catch { /* ignore */ }
    try {
      pass.gain.gain.cancelScheduledValues(0);
      pass.gain.gain.value = 0;
    } catch { /* ignore */ }
    try { pass.gain.disconnect(); } catch { /* ignore */ }
    try { pass.src.stop(0); } catch { /* ignore */ }
    try { pass.src.disconnect(); } catch { /* ignore */ }
  }

  _startTitleIntroLoop({ resume = true } = {}) {
    const bufIntro = this.buffers.get('menu.titleintro');
    if (!bufIntro || !this.ctx) return false;
    const ctx = this.ctx;
    this._newMenuChain();
    const when = ctx.currentTime + 0.06;
    this._menuCursor = when;
    this._titleLoopStart = when;
    this._menuPlan = { phase: 'intro', intro: bufIntro, trans: null, main: null, loop: null };
    const first = this._scheduleMenuPass(bufIntro);
    this._titleIntroSource = first.src;
    this._titleState = 'introLoop';
    this._chainInfo = null;
    this.music = { mode: 'title', source: 'audio', timer: null, track: 'menu.titleintro' };
    this._startMenuKeeper();
    this._pumpMenu();
    if (resume && ctx.state === 'suspended') {
      // Allowed when the visitor has used the site before. If the browser blocks it, the
      // first key press or click unlocks audio and this same loop starts from there.
      try { ctx.resume().catch(() => {}); } catch { /* ignore */ }
    }
    return true;
  }

  /**
   * First main-menu visit. If titleintro is looping, let the current pass finish, then
   * schedule introtransition and titlemain back to back with no gap. If titleintro is not
   * running yet, start it now and chain after one full pass. Without supplied files the
   * procedural menu track is used.
   */
  _beginMainSequence() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const bufIntro = this.buffers.get('menu.titleintro');
    const trans = this.buffers.get('menu.introtransition');
    const main = this.buffers.get('menu.titlemain');
    const hasTrans = !!(trans && trans.duration > 0);
    if (!bufIntro && !hasTrans && !main) {
      this._hardStopMenuChain();
      this._hardStopSynth();
      this._titleState = 'idle';
      this.startMusic('menu');
      return;
    }
    const plan = this._menuPlan;
    const introActive = this._titleState === 'introLoop' && !!this._menuGain && !!plan && plan.phase === 'intro' && !!plan.intro;
    if (introActive) {
      if (!hasTrans && !main) return; // intro only: keep looping
      const spacing = plan.intro.duration - this._menuSeam(plan.intro);
      // Hand-off boundary: the moment the last intro pass starts its fade-out, which is also
      // where the next intro pass would have started. Pick the first boundary safely ahead.
      const k = Math.max(1, Math.ceil((now + 0.08 - this._titleLoopStart) / spacing));
      const handoff = this._titleLoopStart + k * spacing;
      // Drop intro passes already queued at or after the hand-off. The transition pass queued
      // at the hand-off time then crossfades with the last intro pass that is playing.
      for (const pass of [...this._menuPasses]) {
        if (pass.start >= handoff - 0.001) this._cancelMenuPass(pass);
      }
      this._menuCursor = handoff;
      plan.trans = hasTrans ? trans : null;
      plan.main = main || null;
      plan.phase = hasTrans ? 'trans' : 'main';
      const info = { introEnd: handoff, transitionStart: null, transitionEnd: null, mainStart: null, loopIntro: true, fadeOutAt: handoff };
      if (hasTrans) {
        info.transitionStart = handoff;
        info.transitionEnd = handoff + trans.duration - this._menuSeam(trans);
        if (main) info.mainStart = info.transitionEnd;
      } else if (main) {
        info.mainStart = handoff;
      }
      this._chainInfo = info;
      this._titleState = 'chaining';
      this.music = { mode: 'title', source: 'audio', timer: null, track: 'menusequence' };
      this._startMenuKeeper();
      this._pumpMenu();
      return;
    }
    // Title intro was not running: build one chain now.
    this._hardStopSynth();
    this._newMenuChain();
    const when = now + 0.06;
    this._menuCursor = when;
    this._titleLoopStart = when;
    const info = { introEnd: null, transitionStart: null, transitionEnd: null, mainStart: null, loopIntro: false, fadeOutAt: null };
    const fresh = { phase: 'done', intro: bufIntro || null, trans: hasTrans ? trans : null, main: main || null, loop: null };
    this._menuPlan = fresh;
    let cursor = when;
    let firstBuf = null;
    if (bufIntro) {
      firstBuf = bufIntro;
      fresh.phase = hasTrans ? 'trans' : main ? 'main' : 'intro';
      const edge = cursor + bufIntro.duration - this._menuSeam(bufIntro);
      info.fadeOutAt = edge;
      if (hasTrans || main) info.introEnd = edge;
      cursor = edge;
    }
    if (hasTrans) {
      if (!firstBuf) { firstBuf = trans; fresh.phase = 'main'; }
      info.transitionStart = cursor;
      cursor += trans.duration - this._menuSeam(trans);
      info.transitionEnd = cursor;
    }
    if (main) {
      if (!firstBuf) { firstBuf = main; fresh.phase = 'main'; }
      info.mainStart = cursor;
    }
    const first = this._scheduleMenuPass(firstBuf);
    this._titleIntroSource = firstBuf === bufIntro ? first.src : null;
    this._chainInfo = info;
    this._titleState = (hasTrans || main) ? 'chaining' : 'introLoop';
    this.music = { mode: 'title', source: 'audio', timer: null, track: 'menusequence' };
    this._startMenuKeeper();
    this._pumpMenu();
  }

  _startTitleMainLoop() {
    if (!this.ctx) return false;
    const main = this.buffers.get('menu.titlemain');
    if (!main) return false;
    this._hardStopSynth();
    this._newMenuChain();
    const when = this.ctx.currentTime + 0.06;
    this._menuCursor = when;
    this._titleLoopStart = when;
    this._titleMainStart = when;
    this._menuPlan = { phase: 'main', intro: null, trans: null, main, loop: null };
    this._scheduleMenuPass(main, { fadeIn: Math.min(0.25, Math.max(0.02, main.duration / 4)) });
    this._titleState = 'mainLoop';
    this._chainInfo = null;
    this.music = { mode: 'menu', source: 'audio', timer: null, track: 'menu.titlemain' };
    this._startMenuKeeper();
    this._pumpMenu();
    return true;
  }

  /** Title screen: loop titleintro (11.87 s) while the visitor stays on the title. */
  playTitleIntro() {
    const token = this._claimMusic();
    this._hardStopSynth();
    this._hardStopMenuChain();
    this.music = null;
    this._afterPreload(() => {
      if (token !== this._musicToken) return;
      this._startTitleIntroLoop();
    });
  }

  /**
   * Enter (or return to) the main menu.
   * firstEntry=true plays the one-time titleintro -> introtransition -> titlemain sequence with
   * no gaps. Later visits start titlemain right away. Missing files use the procedural track.
   */
  enterMainMenuMusic({ firstEntry = false } = {}) {
    const token = this._claimMusic();
    const keepIntroLoop = this._titleState === 'introLoop' && !!this._menuGain && !!this._menuPlan && this._menuPlan.phase === 'intro' && !!this._menuPlan.intro;
    if (!keepIntroLoop) {
      this._hardStopSynth();
      this._hardStopMenuChain();
    }
    this._afterPreload(() => {
      if (token !== this._musicToken) return;
      if (!this.ensure()) return;
      if (firstEntry) {
        this._beginMainSequence();
        return;
      }
      const ok = this._startTitleMainLoop();
      if (!ok) {
        const anyMenuFile = this.buffers.get('menu.titleintro') || this.buffers.get('menu.introtransition') || this.buffers.get('menu.titlemain');
        if (anyMenuFile) this._beginMainSequence();
        else {
          this._hardStopMenuChain();
          this._hardStopSynth();
          this._titleState = 'idle';
          this.startMusic('menu');
        }
      }
    });
  }

  /** Play a room's supplied loop when configured and loaded; otherwise the procedural track. */
  playRoomMusic(roomId, { fadeIn = 0.35 } = {}) {
    this._claimMusic();
    this._hardStopSynth();
    this._hardStopMenuChain();
    this._hardStopLoopMusic();
    this._stopCutsceneIntro();
    this._stopCutsceneLoop();
    this.stopCutsceneBuildup();
    this.music = null;
    if (!this.ensure()) return false;
    const buf = this.buffers.get(`room.${roomId}`);
    if (buf) {
      const gain = this._newMenuChain();
      const when = this.ctx.currentTime + 0.06;
      this._fadeInMenuGain(gain, fadeIn, when);
      this._menuCursor = when;
      this._titleLoopStart = when;
      this._menuPlan = { phase: 'loop', intro: null, trans: null, main: null, loop: buf };
      this._scheduleMenuPass(buf);
      this._titleState = 'mainLoop';
      this._chainInfo = null;
      this.music = { mode: 'menu', source: 'audio', timer: null, track: `room.${roomId}` };
      this._startMenuKeeper();
      this._pumpMenu();
      return true;
    }
    this.startMusic('menu');
    return false;
  }

  /** Fade all current menu music out over `seconds` while a room transition fades to black. */
  fadeOutMusic(seconds = 0.7) {
    this._claimMusic();
    const ctx = this.ctx;
    if (!ctx) { this.stopMusic(); return; }
    const d = Math.max(0.05, Number(seconds) || 0.7);
    const t = ctx.currentTime;
    const fadeToken = this._fadeToken;
    const ramp = (g) => {
      if (!g) return;
      try {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
        g.gain.linearRampToValueAtTime(0.0001, t + d);
      } catch { /* ignore */ }
    };
    ramp(this._synthGain);
    ramp(this._menuGain);
    if (this.music?.timer) { clearInterval(this.music.timer); this.music.timer = null; }
    setTimeout(() => {
      if (fadeToken !== this._fadeToken) return;
      this._hardStopMenuChain();
      if (this._synthGain) {
        try {
          this._synthGain.gain.cancelScheduledValues(ctx.currentTime);
          this._synthGain.gain.setValueAtTime(1, ctx.currentTime);
        } catch { /* ignore */ }
      }
      this.music = null;
      this._titleState = 'idle';
      this._chainInfo = null;
    }, d * 1000 + 40);
  }

  // ---------------------------------------------------------------------------------------
  // Procedural menu and race music (fallback when no supplied track is mapped)
  // ---------------------------------------------------------------------------------------
  startMusic(name = 'menu') {
    if (!this.ensure()) return;
    // First-mission loop: if the intro cue is still armed, start the loop on the sample where
    // it ends, so the song continues without a gap (GO lands on that same sample).
    const introCue = name === 'firstMission' ? this._cutsceneIntro : null;
    const loopAt = introCue ? introCue.startAt + introCue.duration : 0;
    this.stopMusic();
    this.stopRally();
    // First-mission race music: the supplied loop picks the cutscene song back up from GO.
    if (name === 'firstMission') {
      const buf = this.buffers.get('cutscene.loop');
      if (buf && this.ctx) {
        try {
          const ctx = this.ctx;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          const gain = ctx.createGain();
          gain.gain.value = 1;
          src.connect(gain).connect(this.musicBus);
          src.start(Math.max(ctx.currentTime + 0.012, loopAt));
          this._loopMusic = { src, gain };
          this.music = { mode: 'race', source: 'audio', timer: null, track: 'cutscene.loop' };
          return;
        } catch { /* fall through to the procedural race track */ }
      }
      name = 'race';
    }
    const cfg = name === 'race'
      ? { mode: 'race', bpm: 118, padRoot: 45, chordProg: [0, -4, 3, -2] }
      : { mode: 'menu', bpm: 86, padRoot: 50, chordProg: [0, -3, 2, -5] };
    if (this._synthGain) {
      try {
        this._synthGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this._synthGain.gain.setValueAtTime(1, this.ctx.currentTime);
      } catch { /* ignore */ }
    }
    this._titleState = 'idle';
    const music = this.music = { ...cfg, source: 'synth', step: 0, nextTime: this.ctx.currentTime + 0.08, timer: null };
    music.timer = setInterval(() => this._scheduleMusic(), 55);
    this._scheduleMusic();
  }

  stopMusic() {
    this._claimMusic();
    this._hardStopSynth();
    this._hardStopMenuChain();
    this._hardStopLoopMusic();
    this._stopCutsceneIntro();
    this._stopCutsceneLoop();
    this.stopCutsceneBuildup();
    this.music = null;
    this._titleState = 'idle';
    this._chainInfo = null;
  }

  _scheduleMusic() {
    const m = this.music;
    if (!m || !this.ctx) return;
    const stepDur = 60 / m.bpm / 4;
    while (m.nextTime < this.ctx.currentTime + 0.22) {
      this._musicStep(m, m.step, m.nextTime);
      m.step++;
      m.nextTime += stepDur;
    }
  }

  _musicStep(m, step, t) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const rootShift = m.chordProg[bar % m.chordProg.length];
    const root = m.padRoot + rootShift;
    const delay = Math.max(0, t - this.ctx.currentTime);
    const isRace = m.mode === 'race';
    const bus = this._synthGain || this.musicBus;

    // Warm pad chord at the top of each bar.
    if (s === 0) {
      const padNotes = [root, root + 7, root + 12, root + (isRace ? 15 : 14)];
      padNotes.forEach((note, i) => {
        this._tone({
          freq: MIDI(note), dur: (60 / m.bpm) * 3.5, type: 'triangle',
          gain: isRace ? 0.023 : 0.03, when: delay + i * 0.012, dest: bus,
          attack: 0.35, release: 0.9, detune: (i - 1.5) * 4
        });
      });
    }

    if (isRace) {
      // Kick on every quarter note.
      if (s % 4 === 0) {
        this._tone({ freq: 150, endFreq: 42, dur: 0.16, type: 'sine', gain: 0.16, when: delay, dest: bus, attack: 0.004, release: 0.08 });
      }
      // Snare on beats 2 and 4.
      if (s === 4 || s === 12) {
        this._noiseBurst({ dur: 0.1, gain: 0.055, freq: 1700, when: delay, dest: bus, type: 'bandpass', q: 0.7 });
      }
      // Hi-hats on off-beats.
      if (s % 2 === 0) {
        this._noiseBurst({ dur: 0.025, gain: s % 4 === 2 ? 0.02 : 0.012, freq: 7000, when: delay, dest: bus });
      }
      // Pulsing saw bass on 8th notes.
      if (s % 2 === 0) {
        const bassNotes = [0, 0, 12, 0, 7, 0, 10, 7];
        const octave = bassNotes[(s / 2) % 8];
        this._tone({
          freq: MIDI(root - 12 + octave), dur: 0.18, type: 'sawtooth', gain: 0.05,
          when: delay, dest: bus, attack: 0.008, release: 0.05
        });
      }
      // Arpeggio sparkle.
      if ([0, 3, 6, 10, 13].includes(s)) {
        const arp = [12, 19, 24, 19, 27];
        const note = root + arp[[0, 3, 6, 10, 13].indexOf(s)] + (bar % 2 ? 3 : 0);
        this._tone({ freq: MIDI(note + 12), dur: 0.13, gain: 0.026, type: 'triangle', when: delay, dest: bus, attack: 0.006, release: 0.12 });
      }
    } else {
      // Soft sub pulse.
      if (s === 0 || s === 8) {
        this._tone({ freq: MIDI(root - 12), dur: 0.9, type: 'sine', gain: 0.055, when: delay, dest: bus, attack: 0.08, release: 0.5 });
      }
      // Sparse glassy motif.
      if ([0, 3, 6, 9, 12, 14].includes(s)) {
        const motif = [12, 19, 16, 24, 21, 19];
        const note = root + 12 + motif[[0, 3, 6, 9, 12, 14].indexOf(s)];
        this._tone({ freq: MIDI(note), dur: 0.4, gain: 0.022, type: 'sine', when: delay, dest: bus, attack: 0.03, release: 0.6 });
      }
      // Gentle noise sweep each second bar.
      if (s === 0 && bar % 2 === 0) {
        this._noiseBurst({ dur: 1.6, gain: 0.012, freq: 2600, type: 'bandpass', q: 0.4, when: delay, dest: bus });
      }
    }
  }

  // ---------------------------------------------------------------------------------------
  // Music Rally audio: supplied file when present, clearly-labelled live beat clock otherwise
  // ---------------------------------------------------------------------------------------
  async startRally(musicTrack) {
    this.stopMusic();
    this.stopRally();
    if (!this.ensure()) return { mode: 'beatClock', error: 'Audio context unavailable' };
    // Supplied songs are fetched and decoded at boot together with the rest of the audio.
    if (!this.preloadState.done) { try { await this.preloadPromise; } catch { /* ignore */ } }
    const file = musicTrack?.file || musicTrack?.files?.[0] || '';
    const fallback = (error) => {
      this.rallyMode = 'beatClock';
      this.rallyError = error || 'Audio asset missing';
      return { mode: 'beatClock', error: this.rallyError };
    };
    const buf = musicTrack ? this.buffers.get(`rally.${musicTrack.id}`) : null;
    if (!buf) return fallback(file ? `Audio asset missing at ${file}` : 'No audio file configured');
    if (this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch { /* ignore */ } }
    this.rallyEl = null;
    this._rallyBuf = buf;
    this._rallyGain = this.ctx.createGain();
    this._rallyGain.gain.value = 1;
    this._rallyGain.connect(this.musicBus);
    this._rallySource = null;
    this._rallyPaused = true;
    this._rallyOffset = 0;
    this._rallyStartCtx = 0;
    this._rallyEnded = false;
    this.rallyMode = 'audio';
    this.rallyError = '';
    return { mode: 'audio', error: '' };
  }

  _rallyCurrentTime() {
    if (!this._rallyBuf) return 0;
    if (this._rallyPaused) return this._rallyOffset;
    if (!this.ctx) return this._rallyOffset;
    return Math.max(0, Math.min(this._rallyBuf.duration, this._rallyOffset + Math.max(0, this.ctx.currentTime - this._rallyStartCtx)));
  }

  _stopRallySource() {
    const src = this._rallySource;
    this._rallySource = null;
    if (src) {
      try { src.onended = null; src.stop(); } catch { /* ignore */ }
      try { src.disconnect(); } catch { /* ignore */ }
    }
  }

  _startRallySource(offset = 0) {
    if (!this._rallyBuf || !this._rallyGain || !this.ctx) return;
    const ctx = this.ctx;
    this._stopRallySource();
    const buf = this._rallyBuf;
    const startAt = Math.max(0, Math.min(Math.max(0, buf.duration - 0.01), offset));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this._rallyGain);
    const when = ctx.currentTime + 0.03;
    try { src.start(when, startAt); } catch { return; }
    this._rallySource = src;
    this._rallyOffset = startAt;
    this._rallyStartCtx = when;
    this._rallyPaused = false;
    this._rallyEnded = false;
    src.onended = () => {
      if (this._rallySource === src && !this._rallyPaused) {
        this._rallyEnded = true;
        this._rallySource = null;
      }
    };
  }

  pauseRally() {
    if (this.rallyMode === 'audio' && !this._rallyPaused) {
      this._rallyOffset = this._rallyCurrentTime();
      this._rallyPaused = true;
      this._stopRallySource();
    }
  }

  async resumeRally() {
    if (this.rallyMode === 'audio' && this._rallyPaused && this._rallyBuf && this.ctx) {
      try {
        if (this.ctx.state === 'suspended') await this.ctx.resume();
        const dur = this._rallyBuf.duration;
        const offset = this._rallyEnded || this._rallyOffset >= dur - 0.02 ? 0 : this._rallyOffset;
        this._startRallySource(offset);
      } catch { /* playback can be retried by the next user gesture */ }
    }
  }

  stopRally() {
    this._stopRallySource();
    if (this._rallyGain) {
      try { this._rallyGain.disconnect(); } catch { /* ignore */ }
      this._rallyGain = null;
    }
    this._rallyBuf = null;
    this._rallyPaused = true;
    this._rallyOffset = 0;
    this._rallyStartCtx = 0;
    this._rallyEnded = false;
    this.rallyMode = null;
    this.rallyError = '';
  }

  seekRally(seconds) {
    if (this.rallyMode !== 'audio' || !this._rallyBuf) return;
    const dur = this._rallyBuf.duration;
    const target = Math.max(0, Math.min(Math.max(0, dur - 0.02), Number(seconds) || 0));
    if (this._rallyPaused) {
      this._rallyOffset = target;
      if (target < dur) this._rallyEnded = false;
      return;
    }
    if (Math.abs(target - this._rallyCurrentTime()) < 0.15) return;
    this._startRallySource(target);
  }

  getRallyState() {
    if (this.rallyMode !== 'audio' || !this._rallyBuf) {
      return { mode: this.rallyMode, currentTime: 0, duration: 0, ended: false, error: this.rallyError };
    }
    const currentTime = this._rallyCurrentTime();
    const ended = this._rallyEnded || (!this._rallyPaused && currentTime >= this._rallyBuf.duration - 0.01);
    return { mode: 'audio', currentTime, duration: this._rallyBuf.duration, ended, error: this.rallyError };
  }

  // ---------------------------------------------------------------------------------------
  // First-mission story cutscene (70 BPM supplied tracks)
  //   buildup     loops under the narration; cut off the moment the story cuts to the track
  //   introStart  beat-locked one-shot on the starting-grid B-roll; GO lands on its last sample
  //   loop        looping race music that continues the song from GO (startMusic('firstMission'))
  // ---------------------------------------------------------------------------------------
  _stopCue(cue) {
    if (!cue) return;
    try { cue.src.onended = null; cue.src.stop(); } catch { /* ignore */ }
    try { cue.src.disconnect(); } catch { /* ignore */ }
    try { cue.gain.disconnect(); } catch { /* ignore */ }
  }

  _hardStopLoopMusic() {
    this._stopCue(this._loopMusic);
    this._loopMusic = null;
  }

  _stopCutsceneIntro() {
    this._stopCue(this._cutsceneIntro);
    this._cutsceneIntro = null;
  }

  _stopCutsceneLoop() {
    this._stopCue(this._cutsceneLoop);
    this._cutsceneLoop = null;
  }

  /**
   * GO: adopt the race loop that was queued on the exact sample the intro cue ends, so the
   * song continues with no gap even if this call runs a little late. False when none is queued.
   */
  handOffCutsceneLoop() {
    const loop = this._cutsceneLoop;
    if (!loop) return false;
    this._cutsceneLoop = null;
    this._claimMusic();
    this._hardStopSynth();
    this._hardStopMenuChain();
    this._stopCutsceneIntro();
    this.stopCutsceneBuildup();
    this._loopMusic = loop;
    this.music = { mode: 'race', source: 'audio', timer: null, track: 'cutscene.loop' };
    return true;
  }

  /** Start (or restart) the story buildup track under the cutscene text. Loops while the text runs. */
  playCutsceneBuildup() {
    this.stopCutsceneBuildup();
    if (!this.ensure() || !this.ctx) return false;
    const buf = this.buffers.get('cutscene.buildup');
    if (!buf) return false;
    try { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); } catch { /* ignore */ }
    try {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 1;
      src.connect(gain).connect(this.musicBus);
      src.start();
      this._cutsceneBuildup = { src, gain };
      return true;
    } catch { return false; }
  }

  /** Cut the buildup immediately (the story advances into the starting-grid cue). */
  stopCutsceneBuildup() {
    this._stopCue(this._cutsceneBuildup);
    this._cutsceneBuildup = null;
  }

  /**
   * Start the beat-locked intro cue on the audio clock. Returns its length and the lead time
   * until the first sample, so the race camera, countdown and GO follow the same clock.
   */
  startCutsceneIntro() {
    this._stopCutsceneIntro();
    this._stopCutsceneLoop();
    if (!this.ensure() || !this.ctx) return null;
    const buf = this.buffers.get('cutscene.introStart');
    if (!buf) return null;
    try { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); } catch { /* ignore */ }
    try {
      const ctx = this.ctx;
      const when = ctx.currentTime + 0.03;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 1;
      src.connect(gain).connect(this.musicBus);
      src.start(when);
      this._cutsceneIntro = { src, gain, startAt: when, duration: buf.duration };
      // Queue the race loop on the exact sample where the cue ends: the song continues through
      // GO with no gap, independent of when the frame loop or timers get to start the run.
      const loopBuf = this.buffers.get('cutscene.loop');
      if (loopBuf) {
        const loopSrc = ctx.createBufferSource();
        loopSrc.buffer = loopBuf;
        loopSrc.loop = true;
        const loopGain = ctx.createGain();
        loopGain.gain.value = 1;
        loopSrc.connect(loopGain).connect(this.musicBus);
        const loopAt = when + buf.duration;
        loopSrc.start(loopAt);
        this._cutsceneLoop = { src: loopSrc, gain: loopGain, startAt: loopAt };
      }
      return { duration: buf.duration, lead: Math.max(0, when - ctx.currentTime) };
    } catch { return null; }
  }
}
