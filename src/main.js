import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './style.css';

import { CONFIG } from './data/config.js';
import { TRACKS, TRACK_BY_ID } from './data/tracks.js';
import { VEHICLES } from './data/vehicles.js';
import { MUSIC_TRACKS } from './data/music.js';
import { MISSIONS } from './data/missions.js';
import { buildPreloadManifest, ROOM_TRANSITION } from './data/audio.js';
import { SaveManager } from './systems/SaveManager.js';
import { MissionManager } from './systems/MissionManager.js';
import { InputManager } from './systems/InputManager.js';
import { RaceManager } from './systems/RaceManager.js';
import { AudioManager } from './audio/AudioManager.js';
import { WorldView } from './world/WorldView.js';
import { UIManager } from './ui/UIManager.js';
import { getVehicleView, upgradeCost } from './systems/VehicleSystem.js';
import { formatScore, deepClone } from './systems/utils.js';

// Main-menu showcase: after this many seconds the showroom background fades to black and
// comes back with the next car the player owns.
const MENU_SHOW_INTERVAL = 45;
const MENU_SHOW_FADE_OUT = 1.1;
const MENU_SHOW_HOLD = 0.3;
const MENU_SHOW_FADE_IN = 1.5;
function fadeAlpha(p) {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
}

// Mobile browsers: keep tap and pinch gestures from zooming the game view. iOS Safari ignores the
// viewport's user-scalable=no, so also cancel WebKit's gesture events, the second touch end of a
// quick double tap, two-finger moves outside the driving pads, and snap back to scale 1 if the
// page still ends up zoomed (older browsers, rotation).
const VIEWPORT_META = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
function installZoomGuard() {
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, stop, { passive: false });
  }
  document.addEventListener('dblclick', stop, { passive: false });
  // The on-screen driving pads use pointer events and allow two thumbs at once, so leave them
  // alone (their own touch-action: none already blocks zoom).
  const isGameControl = (target) => !!(target && target.closest && target.closest('#touch-controls, [data-touch]'));
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = performance.now();
    const secondTap = now - lastTouchEnd <= 320;
    lastTouchEnd = now;
    if (secondTap && e.cancelable && !isGameControl(e.target)) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1 && e.cancelable && !isGameControl(e.target)) e.preventDefault();
  }, { passive: false });
  let resetting = false;
  const resetZoom = () => {
    const vv = window.visualViewport;
    if (!vv || vv.scale <= 1.01 || resetting) return;
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    resetting = true;
    meta.setAttribute('content', `${VIEWPORT_META}, minimum-scale=1.0`);
    void document.documentElement.offsetWidth;
    setTimeout(() => {
      meta.setAttribute('content', VIEWPORT_META);
      resetting = false;
    }, 80);
  };
  window.addEventListener('touchend', () => setTimeout(resetZoom, 60), { passive: true });
  window.visualViewport?.addEventListener('resize', resetZoom);
  window.addEventListener('orientationchange', () => setTimeout(resetZoom, 300));
}

/**
 * Game orchestrator. Owns the live systems, connects UI actions to races and keeps
 * the 3D world, audio, save profile and controller state in step.
 */
class Game {
  constructor() {
    const canvas = document.getElementById('world');
    this.starting = false;
    this.lastRaceConfig = null;
    this._previewKey = null;
    this._booted = false;
    this._lastTime = 0;
    this._lastFrame = 0;
    this._mainVisited = false;      // first main-menu visit in this session plays the title sequence once
    this._transitioning = false;
    this._roomTransitionInfo = null;
    this._framesRendered = 0;
    this._bootSplashInfo = null;
    this._menuShow = { phase: 'idle', timer: 0, p: 0, carId: null };
    this._storyPreload = null;     // background build of the first event during the story cutscene

    this.saveManager = new SaveManager();
    this.audio = new AudioManager();
    this.input = new InputManager();
    this.view = new WorldView(canvas, this.saveManager.data.settings.graphics);
    this.missionManager = new MissionManager(this.saveManager);
    this.race = new RaceManager({
      saveManager: this.saveManager,
      missionManager: this.missionManager,
      audio: this.audio,
      input: this.input,
      view: this.view,
      callbacks: this._makeRaceCallbacks()
    });
    this.ui = new UIManager(this);

    this.input.onAnyInput = () => { this.audio.unlock(); };
    this.input.onPause = () => { this._requestPause(); };
    this.input.onGamepadChange = (connected) => {
      if (!this._booted) return;
      if (connected) {
        this.ui.toast('Controller connected. Standard gamepad layout is ready.', 'success', 2600);
        this.audio.sfx('message');
      } else {
        this.ui.toast('Controller disconnected. Keyboard controls remain active.', 'info', 3200);
        this.audio.sfx('message');
      }
      this.ui._renderChrome();
    };

    this._loop = this._loop.bind(this);
    this.applySettings();
  }

  get save() { return this.saveManager; }

  _makeRaceCallbacks() {
    return {
      onHud: (hud) => { this.ui?.updateHud(hud); },
      onFinish: (summary) => { this._handleRaceEnd(summary); },
      onFail: (summary) => { this._handleRaceEnd(summary); },
      onCheckpoint: (info) => { this.ui?.onCheckpoint(info); },
      onLap: (info) => { this.ui?.onLap(info); },
      onCollision: (info) => { this.ui?.onCollision(info); },
      onFeedback: (info) => { this.ui?.onFeedback(info); },
      onReset: () => { this.ui?.onReset(); },
      onSection: (info) => { this.ui?.onSection(info); }
    };
  }

  boot() {
    installZoomGuard();
    // Touch UI (on-screen race controls + tap wording) only when the device tag (user agent)
    // says it is a touch screen device. ?touch=1 forces it on in a desktop browser for testing;
    // ?touch=0 forces it off on a phone.
    const params = new URLSearchParams(location.search);
    const ua = navigator.userAgent || '';
    const uaTouch = /Android|iPhone|iPod|iPad|Mobile|Tablet|Silk|Kindle|PlayBook|BB10|webOS|IEMobile|Opera Mini|HarmonyOS|Mobi/i.test(ua);
    const touch = params.has('touch') ? params.get('touch') !== '0' : uaTouch;
    document.documentElement.classList.toggle('touch-ui', touch);
    const save = this.saveManager.data;
    const view = getVehicleView(save, save.selectedVehicle) || getVehicleView(save, 'falcon_s');
    // Preload every supplied audio file (menu tracks, room tracks, rally tracks, SFX) once at boot.
    // The opening splash covers this; the title track starts as the splash text begins to fade.
    // The story cutscene tracks are only fetched when the story has not been seen yet.
    this.audio.preload(buildPreloadManifest(MUSIC_TRACKS, { cutscene: !save.story?.introDone }));
    this.ui.splashing = true;
    this.view.showShowroom(view, 'menu');
    this.ui.showBoot();
    this.input.setPhase('menu');
    this._booted = true;
    this._lastTime = performance.now();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.race && (this.race.state === 'countdown' || this.race.state === 'running') && !this.race.paused) {
          this._requestPause();
        }
      }
    });
    window.addEventListener('beforeunload', () => { this.saveManager.flush(); });
    window.addEventListener('pagehide', () => { this.saveManager.flush(); });

    requestAnimationFrame(this._loop);
    this._bootSequence();
  }

  /**
   * Boot order (VANTAGE 2.0): save gate (only when an old 1.0 save is waiting) -> Presents splash ->
   * title. The gate runs while the splash is still plain black, so the transfer choice comes first.
   */
  async _bootSequence() {
    try {
      await this._runSaveGate();
    } catch (err) {
      console.warn('[VANTAGE] Save gate failed unexpectedly.', err);
      this._saveGate = null;
      this.ui.hideSaveGate();
    }
    // The gate may have replaced the profile (transfer, new save or offline play).
    const save = this.saveManager.data;
    this.audio.setVolumes(save.settings.audio);
    this.input.setKeyBindings(save.settings.controls.keyboard);
    this.input.setDriveOptions({ deadzone: save.settings.controls.deadzone, steerCurve: save.settings.controls.steerCurve });
    this.view.applyGraphics(save.settings.graphics);
    this.ui._creditsShown = null;
    const view = getVehicleView(save, save.selectedVehicle) || getVehicleView(save, 'falcon_s');
    if (view) this.view.showShowroom(view, 'menu');
    this.ui.showBoot();
    await this._runBootSplash();
    this._bootDone = true;
    // One-time notice about the loaded save (backup used, damaged auto set aside, newer version, offline).
    const notice = this.saveManager.loadNotice;
    if (notice && notice.text) {
      this.saveManager.loadNotice = null;
      const bad = notice.code === 'NEWER_VERSION' || notice.code === 'CORRUPT' || notice.code === 'OFFLINE' || notice.code === 'CORRUPT_JSON' || notice.code === 'CORRUPT_FORMAT' || notice.code === 'CHECKSUM';
      this.ui.toast(notice.text, bad ? 'error' : 'info', 6000);
    }
  }

  // ---------------------------------------------------------------------------------------
  // Save gate: an old 1.0 save was found before the opening splash
  // ---------------------------------------------------------------------------------------
  _runSaveGate() {
    const sm = this.saveManager;
    if (!sm.hasLegacyPending()) return Promise.resolve(false);
    return new Promise((resolve) => {
      this._saveGate = { resolve, phase: 'choice', option: null, result: null, ran: false };
      this.ui.showSaveGate({ phase: 'choice', summary: sm.inspectLegacy() });
    });
  }

  /** Player chose 'transfer' (upgrade the old save) or 'fresh' (archive it and start a new save). */
  saveGateChoose(option) {
    const gate = this._saveGate;
    if (!gate || gate.phase === 'progress') return;
    if (option !== 'transfer' && option !== 'fresh') return;
    this._runSaveGateOption(option);
  }

  async _runSaveGateOption(option) {
    const gate = this._saveGate;
    if (!gate) return;
    gate.phase = 'progress';
    gate.option = option;
    this.audio.sfx('confirm');
    this.ui.showSaveGate({ phase: 'progress', option });
    const onStep = (step) => this.ui.updateSaveGateProgress(step);
    // Let the progress panel paint before the first step starts.
    await this._wait(80);
    let res;
    try {
      res = option === 'transfer' ? await this.saveManager.transferLegacy(onStep) : await this.saveManager.startFresh(onStep);
    } catch (err) {
      console.warn('[VANTAGE] Save gate option failed unexpectedly.', err);
      res = { ok: false, code: err?.code || 'UNKNOWN', reason: err?.message || 'The save could not be completed.' };
    }
    if (this._saveGate !== gate) return;
    gate.result = res;
    gate.ran = true;
    if (res.ok) {
      gate.phase = 'done';
      this.audio.sfx('positive');
      this.ui.showSaveGate({ phase: 'done', option, result: res });
    } else {
      gate.phase = 'error';
      this.audio.sfx('error');
      this.ui.showSaveGate({ phase: 'error', option, result: res });
    }
  }

  saveGateRetry() {
    const gate = this._saveGate;
    if (!gate || gate.phase !== 'error' || !gate.option) return;
    this._runSaveGateOption(gate.option);
  }

  saveGateOffline() {
    const gate = this._saveGate;
    if (!gate || gate.phase !== 'error') return;
    this.saveManager.enterOfflineMode();
    gate.phase = 'done';
    this.saveGateContinue();
  }

  saveGateContinue() {
    const gate = this._saveGate;
    if (!gate || gate.phase === 'choice' || gate.phase === 'progress' || gate.phase === 'error') return;
    this.audio.sfx('confirm');
    this._saveGate = null;
    this.ui.hideSaveGate();
    if (gate.resolve) gate.resolve(true);
  }

  /** Called after a manual slot replaces the live profile (Settings -> Save Slots -> Load). */
  afterProfileChange() {
    this.saveManager.flush();
    this.applySettings();
    this._creditsShown = null;
    this.syncShowroom(this._selectedVehicleView(), 'menu');
    this.ui._renderChrome();
  }

  // ---------------------------------------------------------------------------------------
  // Main frame loop
  // ---------------------------------------------------------------------------------------
  _loop(now) {
    requestAnimationFrame(this._loop);

    const fpsLimit = Number(this.saveManager.data.settings.graphics.fpsLimit) || 0;
    if (fpsLimit > 0) {
      const interval = 1000 / fpsLimit;
      if (now - this._lastFrame < interval - 1.2) return;
      this._lastFrame = now;
    }

    const dt = Math.min(0.05, Math.max(0.0001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    // Poll controller edges and keyboard menu events before anything consumes them.
    this.input.update();
    let events = this.input.consumeEvents();
    if (events.length && !this.starting && !this.ui.loading && !this.ui.transitioning && (!this.ui.splashing || this.ui.saveGate)) {
      // In the garage, Q / E rotate the showroom camera. Do not let those keys switch class tabs.
      if (this.ui.screen === 'garage' && !this.ui.hudActive) {
        events = events.filter((ev) => !(ev.type === 'tab' && ev.source === 'key'));
      }
      if (events.length) this.ui.handleInput(events);
    }

    const race = this.race;
    if (race && (race.state === 'cinematic' || race.state === 'countdown' || race.state === 'running') && !race.paused) {
      race.update(dt);
    }

    this._updateMenuShowcase(dt);
    const showroomScreen = this.ui.screen === 'boot' || this.ui.screen === 'main' || this.ui.screen === 'garage';
    const orbit = showroomScreen && !this.ui.resultOpen ? this.input.getOrbitInput() : 0;
    this.view.update(dt, orbit);
    this._framesRendered++;
  }

  // ---------------------------------------------------------------------------------------
  // Menu routing
  // ---------------------------------------------------------------------------------------
  _wait(ms) { return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms))); }

  /** Resolve once the main loop has rendered `count` showroom frames. */
  _waitBootFrames(count) {
    return new Promise((resolve) => {
      const check = () => { if (this._framesRendered >= count) resolve(); else requestAnimationFrame(check); };
      check();
    });
  }

  /** Resolve once the bundled web fonts used by the title and splash are ready. */
  _fontsReady() {
    try {
      if (!document.fonts) return Promise.resolve();
      const loads = [
        document.fonts.load('500 64px "Barlow Condensed"'),
        document.fonts.load('700 64px "Barlow Condensed"'),
        document.fonts.load('900 64px "Barlow Condensed"'),
        document.fonts.load('500 14px "Inter"'),
        document.fonts.load('600 14px "Inter"'),
        document.fonts.load('700 14px "Inter"')
      ].map((p) => Promise.resolve(p).catch(() => {}));
      return Promise.all([...loads, Promise.resolve(document.fonts.ready).catch(() => {})]);
    } catch { return Promise.resolve(); }
  }

  /**
   * Opening splash, once per page load:
   *   black screen -> "AGuyProductions / ABot Intelligence / presents…" pop up -> 2 s hold
   *   -> loading wheel fades in at the bottom right -> wait until everything important is
   *   ready (decoded audio, fonts, boot screen DOM, first showroom frames) -> text fades out
   *   over 3 s while the title track starts -> black fades away and the title screen
   *   settles into frame. Input stays blocked until the black is gone.
   */
  async _runBootSplash() {
    const splash = document.getElementById('splash');
    const ui = this.ui;
    const info = this._bootSplashInfo = { poppedAt: null, spinnerAt: null, fadeAt: null, revealAt: null, doneAt: null };
    const mark = (key) => { info[key] = Math.round(performance.now()); };
    if (!splash) {
      ui.splashing = false;
      this.audio.playTitleIntro();
      return;
    }
    // Everything important: decoded audio, fonts, boot screen DOM and the first showroom frames.
    const ready = Promise.all([
      Promise.resolve(this.audio.preloadPromise).catch(() => {}),
      this._fontsReady(),
      this._waitBootFrames(4)
    ]);
    // Let the black layer paint before the names pop up.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    splash.classList.add('popped');
    mark('poppedAt');
    // Names stay up for 2 seconds, then the loading wheel fades in at the bottom right.
    await this._wait(2000);
    splash.classList.add('spinner');
    mark('spinnerAt');
    // Keep the wheel up until all preloading has finished, and for a short beat so it registers.
    await ready;
    const beat = 520 - (performance.now() - info.spinnerAt);
    if (beat > 0) await this._wait(beat);
    // Text fades out over 3 seconds; the first title track starts right as the fade begins.
    splash.classList.add('fading');
    mark('fadeAt');
    this.audio.playTitleIntro();
    await this._wait(3000);
    // Text is gone: fade the black away while the title screen settles into frame.
    mark('revealAt');
    ui.revealBoot();
    splash.classList.add('revealing');
    await this._wait(1400);
    splash.remove();
    ui.splashing = false;
    mark('doneAt');
  }

  /**
   * Enter a top-level room with the VANTAGE transition:
   *   0.7 s  screen and music fade out
   *   1.0 s  pure black screen
   *          corner spinner appears while the next room is prepared (at least 0.52 s)
   *   0.52 s fade into the room while its music starts
   * Same-room navigation (tabs, categories, track choice) calls apply() directly.
   */
  changeRoom(room, apply, { force = false } = {}) {
    if (this.starting || this._transitioning) return false;
    const from = this.ui.screen;
    if (!force && (from === room || from === 'boot')) { apply(); return true; }
    this._transitioning = true;
    this.ui.transitioning = true;
    this.input.setPhase('menu');
    this.audio.fadeOutMusic(ROOM_TRANSITION.fadeOutMs / 1000);
    this.ui.beginRoomTransition();
    const info = { from, to: room, startedAt: performance.now(), phases: ['fadeOut'], timings: {} };
    this._roomTransitionInfo = info;
    (async () => {
      let targetRoom = room;
      try {
        await this.ui.roomFadeOut(ROOM_TRANSITION.fadeOutMs);
        info.timings.fadeOutMs = Math.round(performance.now() - info.startedAt);
        info.phases.push('black');
        await this._wait(ROOM_TRANSITION.blackHoldMs);
        info.timings.blackMs = Math.round(performance.now() - info.startedAt);
        this.ui.roomShowSpinner();
        info.phases.push('spinner');
        const spinStart = performance.now();
        info.timings.spinnerShownAt = Math.round(spinStart - info.startedAt);
        await this._wait(60); // let the spinner paint before the next room is built
        try {
          apply();
        } catch (err) {
          console.error('[VANTAGE] Room transition failed.', err);
          this.ui.toast('That room could not be opened. Returning to the main menu.', 'error', 3600);
          targetRoom = 'main';
          try { this._applyMain(); } catch { /* ignore */ }
        }
        info.to = targetRoom;
        info.phases.push('roomReady');
        info.timings.roomReadyAt = Math.round(performance.now() - info.startedAt);
        const remain = ROOM_TRANSITION.spinnerMinMs - (performance.now() - spinStart);
        if (remain > 0) await this._wait(remain);
        // The story cutscene opens silent (its own music starts with the first line).
        if (targetRoom !== 'cutscene') {
          if (targetRoom === 'main') this.audio.enterMainMenuMusic({ firstEntry: false });
          else this.audio.playRoomMusic(targetRoom);
          // Room reveal stinger: MAJOREnter when a major room opens, majorBack when the main menu returns.
          this.audio.sfx(targetRoom === 'main' ? 'majorBack' : 'majorEnter');
        }
        info.phases.push('fadeIn');
        await this.ui.roomFadeIn(ROOM_TRANSITION.fadeInMs);
        info.timings.totalMs = Math.round(performance.now() - info.startedAt);
        info.phases.push('done');
      } finally {
        this._transitioning = false;
        this.ui.transitioning = false;
        this.input.setPhase('menu');
      }
    })();
    return true;
  }

  /** Stop any live run and clear race-only UI. Safe to call from every menu route. */
  _stopRace() {
    this._storyPreload = null;
    if (this.race && this.race.state !== 'idle') this.race.abort();
    this.ui.hudRoot.innerHTML = '';
    this.ui.root.classList.remove('hud-wait');
    this.ui.hideModals();
  }

  enterGame() {
    if (this.starting || this._transitioning || this.ui.splashing) return;
    this.audio.unlock();
    this.input.setPhase('menu');
    // Fresh save, first playthrough: the Play / Enter press opens the story cutscene through the
    // normal loading transition instead of the main menu. It plays once and leads into the first event.
    if (!this.saveManager.data.story?.introDone) { this.startIntroCutscene(); return; }
    const firstEntry = !this._mainVisited;
    this._mainVisited = true;
    this._applyMain();
    // First visit: titleintro's current pass finishes, then introtransition, then titlemain
    // loops. Later visits: titlemain starts immediately.
    this.audio.enterMainMenuMusic({ firstEntry });
  }

  /**
   * Fresh-save opening: title -> loading transition -> story cutscene (main menu is skipped).
   * The cutscene ends in the first event (see startFirstMissionCutscene).
   */
  startIntroCutscene() {
    if (this.starting || this._transitioning) return;
    this._mainVisited = true; // the first-entry title sequence belongs to the main menu; do not replay it later
    this.cancelMissionTypePreview();
    this.changeRoom('cutscene', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.showCutscene();
      this.syncShowroom(this._selectedVehicleView(), 'cutscene');
    }, { force: true });
  }

  /** First event of the story: First Light (Metropolis, Street class), with an eligible owned car. */
  _firstMission() {
    const mission = this.missionManager.getMission('ta_metropolis_first_light')
      || MISSIONS.find((m) => m.unlock && Object.keys(m.unlock).length === 0);
    if (!mission) return null;
    const trackDef = TRACK_BY_ID[mission.track];
    if (!trackDef) return null;
    let vehicleView = this._selectedVehicleView();
    if (!vehicleView || !this.missionManager.checkEligibility(mission, vehicleView).eligible) {
      const eligible = VEHICLES.map((v) => getVehicleView(this.saveManager.data, v.id))
        .find((v) => v && v.owned && this.missionManager.checkEligibility(mission, v).eligible);
      if (eligible) {
        vehicleView = eligible;
        this.saveManager.data.selectedVehicle = eligible.id;
      }
    }
    if (!vehicleView) return null;
    return { mission, trackDef, vehicleView };
  }

  /**
   * Story cutscene, second half: build the first event's track and starting-line intro in the
   * background while the narration keeps playing, so the last Next can cut straight to the
   * B-roll with no loading screen. Idempotent; returns the shared preload record.
   */
  prepareStoryRace() {
    if (this._storyPreload) return this._storyPreload;
    const pre = this._storyPreload = { startedAt: performance.now(), readyAt: null, ready: false, failed: false, first: null, config: null, promise: null };
    const first = this._firstMission();
    pre.first = first;
    if (!first) {
      pre.failed = true;
      pre.promise = Promise.resolve(pre);
      return pre;
    }
    pre.config = {
      type: 'mission', mission: first.mission, trackDef: first.trackDef, vehicleView: first.vehicleView,
      missionId: first.mission.id, cutsceneIntro: true, firstMissionLoop: true, background: true
    };
    this.ui.showCutscenePreload();
    pre.promise = (async () => {
      try {
        // Let the new line and the corner indicator paint before the build blocks the frame.
        await this._wait(60);
        // The intro cue and the loop come from the boot preload; wait for any decode still running.
        await Promise.resolve(this.audio.preloadPromise).catch(() => {});
        if (this._storyPreload !== pre) throw new Error('The story preload was cancelled.');
        await this.race.start({ ...pre.config, callbacks: this._makeRaceCallbacks() });
        if (this.race.state !== 'prepared' || this._storyPreload !== pre) throw new Error('The story race could not be prepared.');
        // Compile the track materials now so the cut to the starting line does not stall.
        this.view.warmupPreparedRace();
        pre.ready = true;
        pre.readyAt = performance.now();
      } catch (err) {
        pre.failed = true;
        console.warn('[VANTAGE] Story preload failed; the loading screen will show instead.', err);
        try { if (this._storyPreload === pre) this.race.abort(); } catch { /* ignore */ }
      }
      if (this._storyPreload === pre) this.ui.finishCutscenePreload();
      return pre;
    })();
    return pre;
  }

  /**
   * Last line of the story narration: the screen is fading to black. When the background
   * preload is done, cut straight to the starting-line B-roll and start the beat-locked cue.
   * If the preload is still running, hold on black until it finishes. If it failed, start the
   * event the normal way with its loading screen.
   */
  async startFirstMissionCutscene() {
    if (this.starting) return;
    const first = this._firstMission();
    if (!first) {
      this.ui.toast('The first event could not be found.', 'error');
      this.goMainAfterStory();
      return;
    }
    const save = this.saveManager.data;
    save.story = { introDone: true }; // the cutscene plays once
    this.saveManager.flush();
    this.ui.raceParent = { type: 'missions', category: first.mission.category, missionId: first.mission.id, trackId: null };
    this.starting = true;
    const pre = this.prepareStoryRace();
    try { await pre.promise; } catch { /* the preload records its own failure */ }
    this.starting = false;
    if (pre.ready && !pre.failed && pre.first && this.race?.state === 'prepared' && this._presentStoryRace(pre.first, pre.config)) return;
    // Fallback: no usable preload, so use the normal start (loading screen, then the cue).
    const config = pre.config
      ? { ...pre.config, background: false }
      : { type: 'mission', mission: first.mission, trackDef: first.trackDef, vehicleView: first.vehicleView, missionId: first.mission.id, cutsceneIntro: true, firstMissionLoop: true };
    this._storyPreload = null;
    this.ui.finishCutscenePreload();
    this._beginRace(config);
  }

  /** Cut from the black story screen straight to the prepared starting-line B-roll (no loading). */
  _presentStoryRace(first, config) {
    if (this.starting) return false;
    const race = this.race;
    if (!race || race.state !== 'prepared') return false;
    this.starting = true;
    try {
      this.ui.hideModals();
      this.ui.hudRoot.innerHTML = '';
      this.input.setPhase('menu');
      // Cut the buildup and start the beat-locked cue as the scene switches to the starting line.
      this.audio.stopMusic();
      this.view.presentPreparedRace();
      const cue = this.audio.startCutsceneIntro();
      if (!race.beginPreparedCutsceneIntro(cue)) throw new Error('The story race was not ready.');
      const { background, ...saved } = config;
      this.lastRaceConfig = saved;
      this.ui.finishCutscenePreload();
      this.ui.showHud(this._raceHudInfo(saved, race));
      this.input.setPhase('race');
      this._storyPreload = null;
      return true;
    } catch (err) {
      console.warn('[VANTAGE] The prepared story race could not be shown.', err);
      try { race.abort(); } catch { /* ignore */ }
      this.input.setPhase('menu');
      return false;
    } finally {
      this.starting = false;
    }
  }

  /** HUD data for a race that just started: shared by the loading-screen start and the story cut. */
  _raceHudInfo(config, race) {
    const { trackDef, mission } = config;
    const isMusic = config.type === 'mission' && mission?.category === 'music_rally';
    const ref = race.reference || {};
    const eyebrow = isMusic
      ? 'MUSIC RALLY // LIVE RHYTHM'
      : config.type === 'time_attack'
        ? 'TIME ATTACK // CLASS RECORD'
        : `${(CONFIG.categories[mission.category]?.label || 'Event').toUpperCase()} // MISSION`;
    const bs = race.beatSync;
    const fallbackBeats = (mission?.timeSignature || race.musicTrack?.timeSignature || [4, 4])[0] || 4;
    return {
      geo: race.geo,
      checkpoints: race.checkpoints,
      trackDef,
      vehicleView: race.vehicleView,
      eventName: ref.eventName || trackDef.name,
      subtitle: ref.subtitle || trackDef.subtitle,
      eyebrow,
      trackName: trackDef.name,
      isMusic,
      trackAccent: trackDef.accent,
      beatsPerMeasure: bs?.beatsPerMeasure || fallbackBeats,
      totalMeasures: bs?.totalMeasures || 0,
      rallyDuration: bs?.duration || 0,
      // Story intro race: keep the HUD hidden until the camera starts easing back to the car.
      hudWait: !!config.cutsceneIntro
    };
  }

  goMainAfterStory() {
    this._mainVisited = true;
    this._applyMain();
  }

  /**
   * Immediate main-menu apply (no transition). Called by enterGame and as a transition target.
   * raceCategory === true shows the in-menu race select (picker) on the remembered race type.
   */
  _applyMain(raceCategory = null) {
    this._stopRace();
    this.input.setPhase('menu');
    this.cancelMissionTypePreview();
    if (raceCategory === true) this.ui.openRaceSelect(null);
    else if (raceCategory) this.ui.openRaceSelect(raceCategory);
    else this.ui.showMain();
  }

  showMain() {
    if (this.starting) return;
    this.changeRoom('main', () => this._applyMain());
  }

  /**
   * Race select inside the main menu. From the main menu this is immediate (no transition);
   * from another room (for example Back in the event section) it uses the normal room transition.
   */
  openRaceSelect(category = null) {
    if (this.starting) return;
    const preset = category && category !== 'all' ? category : true;
    this.changeRoom('main', () => this._applyMain(preset));
  }

  openRecords() {
    this.changeRoom('records', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.showRecords();
    });
  }

  openSettings() {
    this.changeRoom('settings', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.showSettings();
    });
  }

  openCredits() {
    this.changeRoom('credits', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.showCredits();
    });
  }

  handleMainMenu(key) {
    if (this.starting || this._transitioning || this.ui.splashing) return;
    this.audio.unlock();
    if (key === 'play') {
      this.audio.sfx('confirm');
      this.openRaceSelect(null);
    } else if (key === 'garage') {
      this.audio.sfx('confirm');
      this.openGarage(null, {});
    } else if (key === 'timeattack') {
      this.audio.sfx('confirm');
      this.openTimeAttack(this.ui.selectedTrackId || TRACKS[0].id);
    } else if (key === 'musicrally') {
      this.audio.sfx('confirm');
      this.openRaceSelect('music_rally');
    } else if (key === 'records') {
      this.audio.sfx('tab');
      this.openRecords();
    } else if (key === 'settings') {
      this.audio.sfx('tab');
      this.openSettings();
    } else if (key === 'credits') {
      this.audio.sfx('tab');
      this.openCredits();
    }
  }

  openMissions(category = 'all', missionId = null) {
    if (this.starting) return;
    this.cancelMissionTypePreview();
    this.changeRoom('missions', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.prepareMissionContext(category, missionId);
      this.ui.showMissions();
    });
  }

  openTimeAttack(trackId) {
    if (this.starting) return;
    this.changeRoom('timeattack', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.prepareTimeAttackContext(trackId);
      this.ui.showTimeAttack();
    });
  }

  openGarage(returnCtx = null, opts = {}) {
    if (this.starting) return;
    this.changeRoom('garage', () => {
      this._stopRace();
      this.input.setPhase('menu');
      this.ui.showGarage(returnCtx || null, opts || {});
      this.syncShowroom(this.ui.getGarageDisplayView(), 'garage');
    });
  }

  returnFromGarage() {
    if (this.starting) return;
    const ret = this.ui.garageReturn;
    this.ui.garageReturn = null;
    if (!ret) { this.showMain(); return; }
    if (ret.type === 'missions') this.openMissions(ret.category || 'all', ret.missionId || null);
    else if (ret.type === 'timeattack') this.openTimeAttack(ret.trackId || TRACKS[0].id);
    else this.showMain();
  }

  _routeRaceParent() {
    const parent = this.ui.raceParent || {};
    if (parent.type === 'missions') this.openMissions(parent.category || 'all', parent.missionId || null);
    else if (parent.type === 'timeattack') this.openTimeAttack(parent.trackId || TRACKS[0].id);
    else this.showMain();
  }

  // ---------------------------------------------------------------------------------------
  // Main-menu showcase carousel
  // Every ~45 s on the main menu: fade the 3D background to black, swap to the next car
  // from the player's garage, then fade back in. The menu itself stays visible.
  // ---------------------------------------------------------------------------------------
  _ownedShowcaseCars() {
    const save = this.saveManager.data;
    return VEHICLES.filter((v) => save.vehicles?.[v.id]?.owned).map((v) => v.id);
  }

  _updateMenuShowcase(dt) {
    const ui = this.ui;
    const m = this._menuShow;
    const el = document.getElementById('menu-fade');
    const inMenu = this._booted && ui.screen === 'main' && !ui.missionTypePicker && !ui.transitioning && !ui.splashing && !ui.loading && !this.starting;
    if (!inMenu) {
      if (m.phase !== 'idle') { m.phase = 'idle'; m.timer = 0; m.p = 0; m.carId = null; }
      if (el && el.style.opacity !== '0') el.style.opacity = '0';
      return;
    }
    if (m.phase === 'idle') {
      m.phase = 'timer';
      m.timer = 0;
      m.p = 0;
      m.carId = this.saveManager.data.selectedVehicle;
    }
    if (m.phase === 'timer') {
      m.timer += dt;
      if (m.timer >= MENU_SHOW_INTERVAL && this._ownedShowcaseCars().length > 1) { m.phase = 'out'; m.p = 0; }
    } else if (m.phase === 'out') {
      m.p = Math.min(1, m.p + dt / MENU_SHOW_FADE_OUT);
      if (m.p >= 1) { this._swapShowcaseCar(); m.phase = 'hold'; m.p = 0; }
    } else if (m.phase === 'hold') {
      m.p += dt / MENU_SHOW_HOLD;
      if (m.p >= 1) { m.phase = 'in'; m.p = 0; }
    } else if (m.phase === 'in') {
      m.p = Math.min(1, m.p + dt / MENU_SHOW_FADE_IN);
      if (m.p >= 1) { m.phase = 'timer'; m.timer = 0; m.p = 0; }
    }
    let opacity = 0;
    if (m.phase === 'out') opacity = fadeAlpha(m.p);
    else if (m.phase === 'hold') opacity = 1;
    else if (m.phase === 'in') opacity = fadeAlpha(1 - m.p);
    if (el) el.style.opacity = opacity ? opacity.toFixed(3) : '0';
  }

  /** Called while the background is fully black: bring in the next owned car. */
  _swapShowcaseCar() {
    const save = this.saveManager.data;
    const owned = this._ownedShowcaseCars();
    if (owned.length < 2) return;
    const m = this._menuShow;
    const cur = m.carId || save.selectedVehicle;
    const idx = owned.indexOf(cur);
    const nextId = owned[(idx + 1) % owned.length];
    const view = getVehicleView(save, nextId);
    if (!view) return;
    m.carId = nextId;
    this.view.showShowroom(view, 'menu');
  }

  // ---------------------------------------------------------------------------------------
  // 3D scene sync for menus
  // ---------------------------------------------------------------------------------------
  syncShowroom(view, mode = 'menu') {
    if (!view) return;
    this._previewKey = null;
    this.view.showShowroom(view, mode);
  }

  _syncPreview(track, view) {
    if (!track || !view) return;
    const key = `${track.id}|${view.id}|${view.paintId}`;
    if (this.view.mode === 'preview' && this._previewKey === key) return;
    this.view.showTrackPreview(track, view);
    this._previewKey = key;
  }

  _selectedVehicleView() {
    const save = this.saveManager.data;
    return getVehicleView(save, save.selectedVehicle) || getVehicleView(save, 'falcon_s');
  }

  syncMissionPreview() {
    const mission = this.missionManager.getMission(this.ui.selectedMissionId);
    const track = (mission && TRACK_BY_ID[mission.track]) || TRACKS[0];
    this._syncPreview(track, this._selectedVehicleView());
  }

  /**
   * Live 3D preview for the highlighted race type in the in-menu race select. Focus can sweep
   * across tiles faster than a track preview builds, so non-immediate calls settle briefly first.
   */
  syncMissionTypePreview(category, immediate = false) {
    this.cancelMissionTypePreview();
    const mission = this.ui.getMissionTypePreviewMission(category);
    const track = (mission && TRACK_BY_ID[mission.track]) || TRACKS[0];
    const run = () => {
      this._typePreviewTimer = null;
      if (this.ui.screen !== 'main' || !this.ui.missionTypePicker) return;
      this._syncPreview(track, this._selectedVehicleView());
    };
    if (immediate) run();
    else this._typePreviewTimer = setTimeout(run, 180);
  }

  cancelMissionTypePreview() {
    if (this._typePreviewTimer) {
      clearTimeout(this._typePreviewTimer);
      this._typePreviewTimer = null;
    }
  }

  syncTrackPreview() {
    const track = TRACK_BY_ID[this.ui.selectedTrackId] || TRACKS[0];
    this._syncPreview(track, this._selectedVehicleView());
  }

  // ---------------------------------------------------------------------------------------
  // Launching and running races
  // ---------------------------------------------------------------------------------------
  launchMission(id) {
    if (this.starting) return;
    const mission = this.missionManager.getMission(id);
    if (!mission) {
      this.ui.toast('That event could not be found.', 'error');
      this.audio.sfx('lock');
      return;
    }
    const vehicleView = this._selectedVehicleView();
    const eligibility = this.missionManager.checkEligibility(mission, vehicleView);
    if (!eligibility.eligible) {
      this.audio.sfx('lock');
      const first = eligibility.reasons[0];
      const message = first ? `${first.title} — ${first.detail}` : 'This vehicle is not eligible for the event.';
      this.ui.toast(message, 'error', 4600);
      return;
    }
    const trackDef = TRACK_BY_ID[mission.track];
    if (!trackDef) {
      this.ui.toast('The circuit for this event is missing from the track data.', 'error');
      return;
    }
    this.audio.sfx('important');
    this._beginRace({ type: 'mission', mission, trackDef, vehicleView, missionId: mission.id });
  }

  launchTimeAttack(trackId) {
    if (this.starting) return;
    const trackDef = TRACK_BY_ID[trackId];
    if (!trackDef) {
      this.ui.toast('That circuit could not be found.', 'error');
      return;
    }
    const vehicleView = this._selectedVehicleView();
    if (!vehicleView || !vehicleView.owned) {
      this.audio.sfx('lock');
      this.ui.toast('Select an owned vehicle in the garage before starting Time Attack.', 'error');
      return;
    }
    this.audio.sfx('important');
    this._beginRace({ type: 'time_attack', mission: null, trackDef, vehicleView, trackId: trackDef.id });
  }

  async _beginRace(config) {
    if (this.starting || !config) return;
    this.starting = true;
    const { trackDef, vehicleView, mission } = config;
    const isMusic = config.type === 'mission' && mission?.category === 'music_rally';
    try {
      this.ui.hideModals();
      this.ui.hudRoot.innerHTML = '';
      this.input.setPhase('menu');
      this.audio.stopMusic();

      const loadingTitle = isMusic ? 'SYNCING RALLY' : config.type === 'time_attack' ? 'PREPARING GRID' : 'PREPARING EVENT';
      const loadingSub = isMusic
        ? `${trackDef.name}. Probing the supplied soundtrack and starting grid.`
        : `${mission ? mission.name + '  //  ' : ''}${trackDef.name}. Building the circuit.`;
      this.ui.showLoading(loadingTitle, loadingSub);

      // Give the browser one frame to paint the loading screen before heavy scene work.
      await new Promise((resolve) => setTimeout(resolve, 40));

      const startResult = await this.race.start({ ...config, callbacks: this._makeRaceCallbacks() });
      this.lastRaceConfig = config;

      const race = this.race;
      const isCine = !!config.cutsceneIntro && race.state === 'cinematic';
      if (isCine) {
        // Start the beat-locked intro cue as the track is revealed; the cutscene clock follows it.
        const cue = this.audio.startCutsceneIntro();
        race.beginCutsceneIntro(cue);
      }
      this.ui.hideLoading();
      this.ui.showHud(this._raceHudInfo(config, race));
      this.input.setPhase('race');

      if (isMusic && startResult?.musicMode !== 'audio') {
        this.ui.toast('Soundtrack file not supplied yet — Music Rally is running on the labelled live beat clock.', 'info', 4400);
      }
    } catch (err) {
      console.error('[VANTAGE] The session could not start.', err);
      this.ui.hideLoading();
      try { this.race.abort(); } catch { /* ignore */ }
      this.input.setPhase('menu');
      this.ui.toast('The session could not start. Check the console for details.', 'error', 4200);
      this.starting = false;
      this.showMain();
      return;
    } finally {
      this.starting = false;
    }
  }

  _handleRaceEnd(summary) {
    this.input.setPhase('menu');
    this.saveManager.flush();
    this.ui.hideLoading();
    this.ui.showResult(summary);
  }

  retryLast() {
    if (this.starting) return;
    const source = this.lastRaceConfig || this.race.config;
    if (!source) { this.ui.toast('No previous run to retry.', 'error'); return; }
    // The story cutscene plays once: a retry goes straight to the countdown (loop music still on).
    const { cutsceneIntro, ...config } = source;
    this._beginRace(config);
  }

  returnToRaceParent() {
    if (this.starting || this._transitioning) return;
    // The transition fades the result screen out; the target room's apply() stops the race.
    this.input.setPhase('menu');
    this._routeRaceParent();
  }

  quitToRaceParent() {
    if (this.starting || this._transitioning) return;
    this.input.setPhase('menu');
    this._routeRaceParent();
  }

  openGarageFromResult() {
    if (this.starting || this._transitioning) return;
    const parent = this.ui.raceParent;
    this.input.setPhase('menu');
    this.openGarage(parent, {});
  }

  // ---------------------------------------------------------------------------------------
  // Pause
  // ---------------------------------------------------------------------------------------
  _requestPause() {
    const race = this.race;
    if (this.starting || !race) return;
    if (race.paused) { this.resumeFromPause(); return; }
    if (!['countdown', 'running'].includes(race.state)) return;
    if (!race.pause()) return;
    this.ui.showPause();
    this.input.setPhase('pause');
    this.audio.sfx('back');
  }

  resumeFromPause() {
    if (this.starting) return;
    const race = this.race;
    const wasPaused = !!race?.paused;
    this.ui.hidePause();
    if (wasPaused) race.resume();
    this.input.setPhase(race && (race.state === 'countdown' || race.state === 'running') ? 'race' : 'menu');
    this.audio.sfx('confirm');
  }

  restartFromPause() {
    if (this.starting) return;
    const source = this.lastRaceConfig || this.race.config;
    this.ui.hidePause();
    this.ui.hudRoot.innerHTML = '';
    this.input.setPhase('menu');
    if (!source) { this._stopRace(); this.showMain(); return; }
    const { cutsceneIntro, ...config } = source;
    this._beginRace(config);
  }

  // ---------------------------------------------------------------------------------------
  // Garage transactions
  // ---------------------------------------------------------------------------------------
  unlockVehicle(id) {
    const save = this.saveManager.data;
    const view = getVehicleView(save, id);
    if (!view) return { ok: false, message: 'Unknown vehicle.' };
    if (view.owned) {
      save.selectedVehicle = id;
      this.saveManager.flush();
      return { ok: true, name: view.name, vpi: view.vpi, message: `${view.name} is already in your garage and is now the active vehicle.` };
    }
    const cost = view.unlockCost;
    if (save.credits < cost) {
      return { ok: false, message: `Not enough credits for ${view.name}. It costs ${formatScore(cost)} CR; you have ${formatScore(save.credits)} CR.` };
    }
    save.credits -= cost;
    save.vehicles[id].owned = true;
    save.selectedVehicle = id;
    this.saveManager.flush();
    return { ok: true, name: view.name, vpi: view.vpi, message: `${view.name} added to your garage. VPI ${view.vpi}.` };
  }

  buyUpgrade(vehicleId, category) {
    const save = this.saveManager.data;
    const cfg = CONFIG.upgrades[category];
    const view = getVehicleView(save, vehicleId);
    if (!cfg || !view) return { ok: false, message: 'Unknown upgrade category.' };
    if (!view.owned) return { ok: false, message: `Unlock ${view.name} before installing upgrades.` };
    const level = view.upgrades[category] || 0;
    if (level >= cfg.maxLevel) return { ok: false, message: `${cfg.name} is already at its maximum stage.` };
    const cost = upgradeCost(view.base, category, level);
    if (save.credits < cost) {
      return { ok: false, message: `Not enough credits. ${cfg.name} stage ${level + 1} costs ${formatScore(cost)} CR; you have ${formatScore(save.credits)} CR.` };
    }
    const beforeVPI = view.vpi;
    const beforeTier = view.tier.id;
    save.credits -= cost;
    save.vehicles[vehicleId].upgrades[category] = level + 1;
    const after = getVehicleView(save, vehicleId);
    this.saveManager.flush();
    const tierNote = after.tier.id !== beforeTier ? ` — tier ${beforeTier} → ${after.tier.id}` : '';
    return {
      ok: true,
      message: `${cfg.name} stage ${level + 1} installed — VPI ${beforeVPI} → ${after.vpi}${tierNote}.`,
      vpiBefore: beforeVPI, vpiAfter: after.vpi
    };
  }

  // ---------------------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------------------
  applySettings() {
    const s = this.saveManager.data.settings;
    this.view.applyGraphics(s.graphics);
    this.audio.setVolumes(s.audio);
    this.input.setKeyBindings(s.controls.keyboard);
    this.input.setDriveOptions({ deadzone: s.controls.deadzone, steerCurve: s.controls.steerCurve });
    this.saveManager.save();
    this.ui?._renderChrome();
  }

  resetSettings() {
    this.saveManager.data.settings = deepClone(CONFIG.defaultSettings);
    this.applySettings();
    this.saveManager.flush();
  }
}

const game = new Game();
window.__VANTAGE = game;
game.boot();
