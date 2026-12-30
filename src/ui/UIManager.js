import { CONFIG, KEYBOARD_ACTIONS } from '../data/config.js';
import { VEHICLES, VEHICLE_CLASSES, CLASS_BY_ID, VEHICLE_BY_ID } from '../data/vehicles.js';
import { TRACKS, TRACK_BY_ID } from '../data/tracks.js';
import { MISSIONS, MEDAL_LABEL, MEDAL_RANK } from '../data/missions.js';
import { MUSIC_BY_ID } from '../data/music.js';
import {
  getVehicleView, getAllVehicleViews, getGarageStats, getXPInfo, isPaintUnlocked,
  upgradeCost, nextTier, PROFILE_KEYS, PROFILE_LABELS, VEHICLE_CLASSES as CLASSES
} from '../systems/VehicleSystem.js';
import { buildTrackGeometry } from '../systems/TrackGeometry.js';
import { buildMetre } from '../systems/BeatSynchronizer.js';
import {
  formatTime, formatTimeShort, formatScore, formatNumber, formatThreshold, formatDelta, formatDate,
  escapeHTML, clamp, deepClone
} from '../systems/utils.js';
import { FocusManager } from './FocusManager.js';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { BootScreen, MainMenu } from './MainMenu.jsx';

const CATEGORY_KEYS = Object.keys(CONFIG.categories);
const RECORD_TABS = [
  { id: 'bests', label: 'TIME ATTACK' },
  { id: 'missions', label: 'MISSIONS' },
  { id: 'vehicles', label: 'GARAGE' },
  { id: 'leaderboards', label: 'LEADERBOARDS' },
  { id: 'career', label: 'CAREER' }
];
const SETTINGS_TABS = [
  { id: 'graphics', label: 'GRAPHICS' },
  { id: 'audio', label: 'AUDIO' },
  { id: 'gameplay', label: 'GAMEPLAY' },
  { id: 'controls', label: 'CONTROLS' },
  { id: 'slots', label: 'SAVE SLOTS' }
];
// Save gate (VANTAGE 2.0): progress steps shown while an old 1.0 save is transferred or a new one is made.
const SAVE_GATE_STEPS = {
  transfer: ['Reading the old save', 'Checking the save version', 'Upgrading the save to v2', 'Writing the new auto save', 'Verifying the new save', 'Archiving the old save'],
  fresh: ['Archiving the old save', 'Creating a new save', 'Writing the new auto save', 'Verifying the new save']
};

// Touch steering controls: the player can switch between the centred slider (default), the
// original ◀ ▶ buttons, and a draggable steering wheel. The choice is kept between sessions.
// Tracks offered outside their exclusive mission (the Fraud Layer track is hidden from Time Attack).
const SELECTABLE_TRACKS = TRACKS.filter((t) => !t.exclusive);
const TOUCH_STEER_KEY = 'vantage-race-club.touchSteer.v1';
const TOUCH_STEER_MODES = ['slider', 'buttons', 'wheel'];
const TOUCH_WHEEL_MAX_RAD = (110 * Math.PI) / 180; // wheel rotation at full lock

// First-mission story cutscene narration (fresh save only, before the first event).
// Each line advances on A / Enter / click. The room behind fades in after the first line and
// fades back to black under the last one.
const CUTSCENE_LINES = [
  'Finally...',
  'You made it into the club.',
  'You have a lot of things ahead of you...',
  "But that hasn't stopped you, hasn't it?",
  "That doesn't meant its gonna be easy, though.",
  'You have ranks to climb,',
  'People to beat,',
  'Races to win...',
  'You are in...',
  'But you have to fight to STAY in.'
];
const CUTSCENE_FADE_IN_MS = 3200;    // slow fade from black into the dark-room car B-roll
const CUTSCENE_FADE_BLACK_MS = 2600; // slow fade back to black under the last line
// Second half of the narration: from this line on the first event's track and starting-line
// intro are built in the background, with a small bottom-right indicator until they are ready.
const CUTSCENE_PRELOAD_INDEX = Math.ceil(CUTSCENE_LINES.length / 2);

const miniCache = new Map();
function getMiniPath(trackId) {
  if (miniCache.has(trackId)) return miniCache.get(trackId);
  const track = TRACK_BY_ID[trackId];
  const geo = buildTrackGeometry(track, 96);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of geo.samples) {
    minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
    minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
  }
  const map = (x, z) => [6 + ((x - minX) / (maxX - minX || 1)) * 108, 6 + ((z - minZ) / (maxZ - minZ || 1)) * 52];
  const pts = geo.samples.map((s) => map(s.pos.x, s.pos.z));
  const d = 'M ' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ') + ' Z';
  const start = pts[0];
  const info = { d, start, length: Math.round(geo.length) };
  miniCache.set(trackId, info);
  return info;
}

function miniSvg(trackId, cls = '') {
  const { d, start } = getMiniPath(trackId);
  return `<svg class="track-mini ${cls}" viewBox="0 0 120 64" aria-hidden="true"><path d="${d}" /><circle cx="${start[0].toFixed(1)}" cy="${start[1].toFixed(1)}" r="2.4" /></svg>`;
}

function medalDot(medal) { return `<span class="medal-dot ${medal || 'none'}"></span>`; }
function medalWord(medal) { return MEDAL_LABEL[medal || 'none'] || 'FINISH'; }
function tierBadge(tier, cls = '') { return `<span class="tier-badge ${cls}" style="--tier:${tier.color}">${tier.id}</span>`; }
function diffPips(difficultyId) {
  const d = CONFIG.difficulty[difficultyId] || CONFIG.difficulty.beginner;
  return `<span class="diff-pips" style="--dc:${d.color}" title="${d.label}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= d.level ? 'on' : ''}"></i>`).join('')}</span>`;
}
function categoryLabel(cat) { return CONFIG.categories[cat]?.label || cat; }
function classLabel(id) { return CLASS_BY_ID[id]?.name || id; }
function categoryBadge(cat) {
  return `<span class="cat-badge cat-${cat}">${CONFIG.categories[cat]?.short || 'EV'}</span>`;
}
function scoreLabel(scoreType) {
  return { time: 'TIME', drift: 'DRIFT SCORE', topSpeed: 'TOP SPEED', avgSpeed: 'AVG SPEED', musicScore: 'RALLY SCORE' }[scoreType] || 'SCORE';
}

export class UIManager {
  constructor(game) {
    this.game = game;
    this.screen = 'boot';
    this.hudActive = false;
    this.loading = false;
    this._creditsShown = null;
    this.transitioning = false;
    this.splashing = false;
    this._transitionEl = null;
    this.remapping = null;
    this.resultOpen = false;
    this.pauseOpen = false;
    this.compareOpen = false;
    this.garageReturn = null;
    this.garageFilter = 'all';
    this.garagePreviewId = null;
    this.startOverlayOpen = false;
    this.cutscene = null;
    this.missionCategory = 'all';
    this.selectedMissionId = null;
    this.selectedTrackId = TRACKS[0].id;
    this.recordsTab = 'bests';
    this.settingsTab = 'graphics';
    this.lbTrackId = TRACKS[0].id;
    this.lbClassId = 'street';
    this.compareId = null;
    this.raceParent = { type: 'missions', category: 'all', missionId: null, trackId: TRACKS[0].id };
    this.currentHud = null;
    this._hudFrame = 0;
    this._lastConfirmAt = 0;
    this._sectionTimer = null;
    this._remapHandler = null;
    // Touch steering: slider (default), buttons or wheel; one active drag for the slider / wheel.
    this.touchSteerMode = this._loadTouchSteerMode();
    this._touchSteerDrag = null;
    this._lastTouchSteer = 0;
    this._touchRoot = null;
    // React roots for the Motion-animated title and main-menu screens, and the bridges
    // FocusManager / revealBoot() use to talk to them.
    this._reactRoot = null;
    this._mainFocusCb = null;
    this._mainTypeCb = null;
    this._bootRevealFn = null;
    // In-menu race select (part of the main menu, no room transition).
    this.missionTypePicker = false;
    this.missionTypeFocus = null;
    // VANTAGE 2.0: pre-splash save gate state, and the pending slot action that needs a second press.
    this.saveGate = null;
    this.slotConfirm = null;
    this._impactTimer = null;
    this._flashTimer = null;

    this.root = document.getElementById('ui');
    // The save gate lives above the opening splash in its own root (outside #ui). Its buttons
    // are found by the shared FocusManager because they sit inside a .modal-layer.open.
    this.gateRoot = document.getElementById('save-gate-root');
    if (this.gateRoot) {
      this.gateRoot.addEventListener('click', (e) => this._onClick(e));
      this.gateRoot.addEventListener('pointerover', (e) => {
        if (!this.saveGate || this.saveGate.phase === 'progress') return;
        const el = e.target.closest?.('[data-focus]');
        if (el && el.getClientRects().length) this.focus.focus(el, { sound: false, scroll: false });
      });
    }
    // On-screen touch controls: one entry per finger (pointerId) holding a [data-touch] button.
    this._touchPointers = new Map();
    this.root.addEventListener('pointerdown', (e) => this._onTouchDown(e), { passive: false });
    window.addEventListener('pointermove', (e) => this._onTouchMove(e));
    window.addEventListener('pointerup', (e) => this._onTouchUp(e));
    window.addEventListener('pointercancel', (e) => this._onTouchUp(e));
    window.addEventListener('blur', () => this._releaseTouchInputs());
    this.root.innerHTML = `
      <div id="topbar" class="topbar">
        <div class="brand-mini"><span class="brand-mark">V</span><span class="brand-text"><b>VANTAGE</b><small>RACE CLUB</small></span></div>
        <div class="top-meta">
          <div class="meta-pill"><span class="meta-label">CREDITS</span><b id="meta-credits">0</b></div>
          <div class="meta-pill"><span class="meta-label">GARAGE</span><b id="meta-garage">0 / 0</b></div>
          <div class="meta-pill pad-pill" id="meta-pad"><span class="pad-dot"></span><span id="meta-pad-text">KEYBOARD</span></div>
        </div>
      </div>
      <main id="screen-root"></main>
      <div id="hud-root"></div>
      <div id="modal-root"></div>
      <div id="remap-root"></div>
      <div id="loading-root"></div>
      <div id="transition-root"></div>
      <div id="toast-root"></div>
      <footer id="helpbar" class="helpbar">
        <span id="help-context" class="help-context"></span>
        <span id="help-keys" class="help-keys"></span>
      </footer>`;
    this.screenRoot = document.getElementById('screen-root');
    this.hudRoot = document.getElementById('hud-root');
    this.modalRoot = document.getElementById('modal-root');
    this.remapRoot = document.getElementById('remap-root');
    this.loadingRoot = document.getElementById('loading-root');
    this.transitionRoot = document.getElementById('transition-root');
    this.toastRoot = document.getElementById('toast-root');
    this.focus = new FocusManager(this);
    this.hudEl = null;

    // Pointer position tracker. When the main menu opens, a synthetic pointerover can fire for
    // the row that now sits under a resting cursor (for example right after clicking PRESS
    // ENTER); _hoverGate holds that position so only real pointer movement moves focus.
    this._lastPointer = { x: null, y: null };
    this._hoverGate = null;
    this.root.addEventListener('pointermove', (e) => { this._lastPointer.x = e.clientX; this._lastPointer.y = e.clientY; }, { passive: true, capture: true });
    this.root.addEventListener('pointerdown', (e) => { this._lastPointer.x = e.clientX; this._lastPointer.y = e.clientY; this._hoverGate = null; }, { passive: true, capture: true });
    this.root.addEventListener('click', (e) => this._onClick(e));
    this.root.addEventListener('input', (e) => this._onSettingInput(e));
    this.root.addEventListener('pointerover', (e) => {
      if (this.loading || this.transitioning || this.splashing || this.remapping) return;
      const el = e.target.closest?.('[data-focus]');
      if (!el || !el.getClientRects().length) return;
      if (this._hoverGate) {
        const moved = Math.abs(e.clientX - this._hoverGate.x) > 0.5 || Math.abs(e.clientY - this._hoverGate.y) > 0.5;
        if (!moved) return;
        this._hoverGate = null;
      }
      this.focus.focus(el, { sound: false, scroll: false });
    });
    document.addEventListener('fullscreenchange', () => {
      const g = this.game.save.data.settings.graphics;
      g.windowMode = document.fullscreenElement ? 'fullscreen' : 'windowed';
      this.game.applySettings();
      if (this.screen === 'settings' && !this.modalRoot.querySelector('.modal-layer.open')) {
        this.showSettings('setting:graphics.windowMode');
      }
    });
    this._renderChrome();
  }

  get save() { return this.game.save.data; }

  // ---------------------------------------------------------------------------------------
  // Chrome, toasts, loading, input
  // ---------------------------------------------------------------------------------------
  _renderChrome() {
    const save = this.save;
    const credits = document.getElementById('meta-credits');
    const garage = document.getElementById('meta-garage');
    if (credits) {
      const target = save.credits;
      if (this._creditsShown == null) {
        credits.textContent = formatScore(target);
        this._creditsShown = target;
      } else if (this._creditsShown !== target) {
        const from = this._creditsShown;
        this._creditsShown = target;
        this._rollNumber(credits, from, target, { duration: 700, format: formatScore });
      }
    }
    if (garage) {
      const owned = VEHICLES.filter((v) => save.vehicles[v.id]?.owned).length;
      garage.textContent = `${owned} / ${VEHICLES.length}`;
    }
    const pad = document.getElementById('meta-pad');
    const padText = document.getElementById('meta-pad-text');
    if (pad && padText) {
      pad.classList.toggle('online', !!this.game.input?.connected);
      padText.textContent = this.game.input?.connected ? 'CONTROLLER ONLINE' : 'KEYBOARD';
    }
    this._refreshChromeVisibility();
  }

  _refreshChromeVisibility() {
    const modalOpen = !!this.modalRoot.querySelector('.modal-layer.open');
    this.root.classList.toggle('is-hud', this.hudActive);
    this.root.classList.toggle('is-boot', this.screen === 'boot');
    this.root.classList.toggle('no-chrome', modalOpen || this.loading || this.hudActive || this.screen === 'boot' || this.screen === 'cutscene' || !!this.saveGate);
  }

  /**
   * Roll a number from `from` to `to` with an ease-out stop. Every step the displayed value
   * advances plays the short `tick` sound (scrollmoveclick), so the clicks slow to a stop
   * with the number. Used for reward counters, the credit balance and VPI after upgrades.
   */
  _rollNumber(el, from, to, { duration = 900, format = (v) => String(v), prefix = '', suffix = '' } = {}) {
    if (!el) return;
    const delta = to - from;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const token = (el._rollToken = (el._rollToken || 0) + 1);
    if (!delta || reduce) {
      el.textContent = `${prefix}${format(to)}${suffix}`;
      return;
    }
    // One tick per step: larger values advance in tens/hundreds so the ticker stays readable.
    const unit = Math.max(1, Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.abs(delta))) - 2)));
    const start = performance.now();
    let lastUnits = 0;
    el.textContent = `${prefix}${format(from)}${suffix}`;
    const step = () => {
      if (el._rollToken !== token) return;
      const t = Math.min(1, (performance.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = from + delta * eased;
      const units = Math.floor(Math.abs(value - from) / unit);
      if (units > lastUnits) {
        lastUnits = units;
        this.game.audio.sfx('tick');
      }
      if (t >= 1) {
        el.textContent = `${prefix}${format(to)}${suffix}`;
        return;
      }
      el.textContent = `${prefix}${format(Math.round(value))}${suffix}`;
      setTimeout(step, 33);
    };
    setTimeout(step, 33);
  }

  updateHelp(el) {
    if (this.hudActive) return;
    const ctx = document.getElementById('help-context');
    const keys = document.getElementById('help-keys');
    if (!ctx || !keys) return;
    let text = el?.dataset?.help || '';
    if (!text) {
      text = {
        boot: 'Press ENTER or controller A to enter the club.',
        main: this.missionTypePicker
          ? 'Pick a race type to preview it. Press A or click to open its events.'
          : 'Choose an option. The showroom stays live behind the menu.',
        missions: 'Highlight an event to read its briefing. Press A to open the garage and choose your car. LB / RB switch type.',
        garage: 'Pick a car to inspect it. LB / RB switch class. Q / E or triggers rotate the camera.',
        timeattack: 'Pick a circuit. LB / RB step through tracks.',
        records: 'LB / RB switch record tabs.',
        settings: 'Use UP / DOWN to choose a row. LEFT / RIGHT changes its value.',
        credits: 'Back returns to the main menu.',
        savegate: 'Choose how to bring your old save into the new save system.',
        cutscene: 'Press A or ENTER to continue.'
      }[this.screen] || '';
    }
    const garageMission = this.screen === 'garage' && !this.startOverlayOpen ? this._garageMission() : null;
    if (garageMission) text = `Choose a car for ${garageMission.name}. Press A to confirm the car. LB / RB switch class. Q / E or triggers rotate the camera.`;
    if (this.screen === 'settings' && this._isTouchUI()) text = 'Tap − or + to change a value. Drag a slider or tap a switch.';
    ctx.textContent = text;
    // The React main menu follows keyboard / controller focus: the root menu highlights the
    // focused entry, the race select highlights the focused mission type and its preview.
    // In the event section the highlighted event drives the briefing and the 3D preview.
    const focusKey = el?.dataset?.focusKey || null;
    if (this.screen === 'main' && this.missionTypePicker) {
      if (focusKey && focusKey.startsWith('mtype:') && focusKey !== 'mtype:back') this._onMissionTypeFocus(focusKey.slice(6));
    } else if (this.screen === 'missions' && focusKey && focusKey.startsWith('mission:')) {
      this._onMissionFocus(focusKey.slice(8));
    } else if (this.screen === 'main' && this._mainFocusCb) {
      this._mainFocusCb(focusKey);
    }
    const adjust = el?.dataset?.navAdjust === '1';
    keys.innerHTML = adjust
      ? '<kbd>◀</kbd><kbd>▶</kbd> CHANGE <span class="sep"></span> <kbd>A</kbd> INCREASE <span class="sep"></span> <kbd>B</kbd> BACK'
      : (this.screen === 'main' && this.missionTypePicker)
        ? '<kbd>◀</kbd><kbd>▶</kbd><kbd>▲</kbd><kbd>▼</kbd> CHOOSE <span class="sep"></span> <kbd>A</kbd> OPEN EVENTS <span class="sep"></span> <kbd>B</kbd> BACK'
        : (this.screen === 'missions' && focusKey && focusKey.startsWith('mission:'))
          ? '<kbd>◀</kbd><kbd>▶</kbd><kbd>▲</kbd><kbd>▼</kbd> CHOOSE <span class="sep"></span> <kbd>A</kbd> PICK CAR <span class="sep"></span> <kbd>B</kbd> BACK <span class="sep"></span> <kbd>LB</kbd><kbd>RB</kbd> TYPE'
          : garageMission
            ? '<kbd>◀</kbd><kbd>▶</kbd><kbd>▲</kbd><kbd>▼</kbd> NAVIGATE <span class="sep"></span> <kbd>A</kbd> CONFIRM CAR <span class="sep"></span> <kbd>B</kbd> BACK <span class="sep"></span> <kbd>LB</kbd><kbd>RB</kbd> CLASS'
            : '<kbd>◀</kbd><kbd>▶</kbd><kbd>▲</kbd><kbd>▼</kbd> NAVIGATE <span class="sep"></span> <kbd>A</kbd> SELECT <span class="sep"></span> <kbd>B</kbd> BACK <span class="sep"></span> <kbd>LB</kbd><kbd>RB</kbd> TABS';
  }

  toast(message, kind = 'info', duration = 3000) {
    if (!message) return;
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.innerHTML = `<span class="toast-mark"></span><span>${escapeHTML(message)}</span>`;
    this.toastRoot.appendChild(t);
    while (this.toastRoot.children.length > 4) this.toastRoot.firstChild.remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 260);
    }, duration);
  }

  // ---------------------------------------------------------------------------------------
  // Room transition overlay: black fade, hold, corner spinner, fade into the next room
  // ---------------------------------------------------------------------------------------
  beginRoomTransition() {
    this.toastRoot.innerHTML = '';
    if (this.remapRoot) this.remapRoot.innerHTML = '';
    this.transitionRoot.innerHTML = '<div class="room-transition" id="room-transition" role="status" aria-live="polite"><div class="rt-spinner" aria-hidden="true"></div></div>';
    this._transitionEl = document.getElementById('room-transition');
  }

  roomFadeOut(ms = 700) {
    const el = this._transitionEl;
    if (!el) return Promise.resolve();
    return new Promise((resolve) => {
      el.style.transition = 'none';
      el.style.opacity = '0';
      void el.offsetWidth; // commit the transparent start state before fading
      el.classList.add('active');
      el.style.transition = `opacity ${ms}ms ease`;
      el.style.opacity = '1';
      setTimeout(resolve, ms + 30);
    });
  }

  roomShowSpinner() {
    if (this._transitionEl) this._transitionEl.classList.add('spinner');
  }

  roomFadeIn(ms = 520) {
    const el = this._transitionEl;
    if (!el) return Promise.resolve();
    return new Promise((resolve) => {
      el.classList.remove('spinner');
      el.style.transition = `opacity ${ms}ms ease`;
      el.style.opacity = '0';
      setTimeout(() => {
        if (this._transitionEl === el) {
          el.remove();
          this._transitionEl = null;
        }
        resolve();
      }, ms + 30);
    });
  }

  showLoading(text = 'PREPARING GRID', sub = 'Building the circuit. This takes a moment.') {
    this.loading = true;
    this.loadingRoot.innerHTML = `<div class="loading-layer open"><div class="loading-box"><div class="loading-spinner"></div><span class="eyebrow">VANTAGE RACE CLUB</span><h2>${escapeHTML(text)}</h2><p>${escapeHTML(sub)}</p></div></div>`;
    this._refreshChromeVisibility();
  }

  hideLoading() {
    this.loading = false;
    this.loadingRoot.innerHTML = '';
    this._refreshChromeVisibility();
  }

  _showEl(el) { el?.classList.add('show'); }
  _hideEl(el) { el?.classList.remove('show'); }

  // ---------------------------------------------------------------------------------------
  // Input events
  // ---------------------------------------------------------------------------------------
  handleInput(events) {
    if (this.saveGate) { this._handleSaveGateInput(events); return; }
    if (this.loading || this.transitioning || this.splashing) return;
    if (this.remapping) {
      for (const ev of events) if (ev.type === 'back') this._cancelRemap();
      return;
    }
    for (const ev of events) {
      if (ev.type === 'nav') {
        if (this.hudActive) continue;
        this.focus.move(ev.dir);
      } else if (ev.type === 'confirm') {
        if (this.hudActive) continue;
        const now = performance.now();
        if (now - this._lastConfirmAt < 170) continue;
        this._lastConfirmAt = now;
        this.focus.activate();
      } else if (ev.type === 'back') {
        this.handleBack();
      } else if (ev.type === 'tab') {
        this._handleTab(ev.dir);
      }
    }
  }

  handleBack() {
    if (this.loading || this.transitioning || this.splashing || this.remapping || this.hudActive) return;
    if (this.screen === 'cutscene') return; // the story plays through: Next only
    if (this.modalRoot.querySelector('.compare-layer.open')) { this.closeCompare(); return; }
    if (this.modalRoot.querySelector('.pause-layer.open')) { this.game.resumeFromPause(); return; }
    if (this.modalRoot.querySelector('.result-layer.open')) { this.game.returnToRaceParent('result'); return; }
    if (this.modalRoot.querySelector('.start-layer.open')) { this._closeStartOverlay(); return; }
    if (this.screen === 'main') {
      // Back on the race select closes it (no transition); Back on the root menu does nothing.
      if (this.missionTypePicker) { this.game.audio.sfx('back'); this.game.showMain(); }
      return;
    }
    if (this.screen === 'garage' && this.garageReturn) { this.game.returnFromGarage(); return; }
    this.game.audio.sfx('back');
    // Back from the event section returns to the race-type select in the main menu.
    if (this.screen === 'missions') { this.game.openRaceSelect(this.missionCategory === 'all' ? null : this.missionCategory); return; }
    this.game.showMain();
  }

  _handleTab(dir) {
    if (this.loading || this.transitioning || this.splashing || this.remapping || this.hudActive) return;
    if (this.modalRoot.querySelector('.modal-layer.open')) return;
    if (this.screen === 'missions') {
      const cats = ['all', ...CATEGORY_KEYS];
      const idx = (cats.indexOf(this.missionCategory) + dir + cats.length) % cats.length;
      this.game.openMissions(cats[idx], null);
      this.game.audio.sfx('tab');
    } else if (this.screen === 'garage') {
      // LB / RB step only through the class tabs this garage shows (an event off the garage
      // offers just the classes its cars can have). Focus lands on the displayed car afterwards.
      const classes = this._garageTabIds();
      const idx = (Math.max(0, classes.indexOf(this.garageFilter)) + dir + classes.length) % classes.length;
      this._setGarageFilter(classes[idx]);
      const display = this.getGarageDisplayView();
      if (display) this.focus.refresh(`vehicle:${display.id}`);
      this.game.audio.sfx('tab');
    } else if (this.screen === 'timeattack') {
      const idx = (SELECTABLE_TRACKS.findIndex((t) => t.id === this.selectedTrackId) + dir + SELECTABLE_TRACKS.length) % SELECTABLE_TRACKS.length;
      this.game.openTimeAttack(SELECTABLE_TRACKS[idx].id);
      this.game.audio.sfx('tab');
    } else if (this.screen === 'records') {
      const idx = (RECORD_TABS.findIndex((t) => t.id === this.recordsTab) + dir + RECORD_TABS.length) % RECORD_TABS.length;
      this.recordsTab = RECORD_TABS[idx].id;
      this.showRecords(`rtab:${this.recordsTab}`, true);
      this.game.audio.sfx('tab');
    } else if (this.screen === 'settings') {
      const idx = (SETTINGS_TABS.findIndex((t) => t.id === this.settingsTab) + dir + SETTINGS_TABS.length) % SETTINGS_TABS.length;
      this.settingsTab = SETTINGS_TABS[idx].id;
      this.showSettings(`stab:${this.settingsTab}`, true);
      this.game.audio.sfx('tab');
    }
  }

  _loadTouchSteerMode() {
    try {
      const saved = localStorage.getItem(TOUCH_STEER_KEY);
      if (TOUCH_STEER_MODES.includes(saved)) return saved;
    } catch { /* storage unavailable */ }
    return 'slider';
  }

  /** Switch the touch steering control: 'slider' | 'buttons' | 'wheel'. */
  setTouchSteerMode(mode) {
    if (!TOUCH_STEER_MODES.includes(mode)) mode = 'slider';
    this.touchSteerMode = mode;
    try { localStorage.setItem(TOUCH_STEER_KEY, mode); } catch { /* ignore */ }
    this._releaseTouchInputs();
    this._applyTouchSteerMode();
  }

  cycleTouchSteerMode() {
    const i = TOUCH_STEER_MODES.indexOf(this.touchSteerMode);
    this.setTouchSteerMode(TOUCH_STEER_MODES[(i + 1) % TOUCH_STEER_MODES.length]);
  }

  _applyTouchSteerMode() {
    if (this._touchRoot) this._touchRoot.dataset.steerMode = this.touchSteerMode;
    const label = document.getElementById('tc-mode-label');
    if (label) label.textContent = this.touchSteerMode.toUpperCase();
  }

  _applyTouchSteerVisual(steer) {
    const root = this._touchRoot;
    if (!root) return;
    root.style.setProperty('--s', steer.toFixed(3));
    root.style.setProperty('--sl', Math.max(0, -steer).toFixed(3));
    root.style.setProperty('--sr', Math.max(0, steer).toFixed(3));
  }

  /** Send analog touch steering (-1 left .. +1 right) to the input manager and move the widget. */
  _setTouchSteer(value) {
    const v = Math.max(-1, Math.min(1, Number(value) || 0));
    this._lastTouchSteer = v;
    this.game.input.setTouchSteer?.(v);
    this._applyTouchSteerVisual(v);
  }

  /** Release every held touch button / steering drag (mode switch, pause, window blur). */
  _releaseTouchInputs() {
    for (const [id, rec] of Array.from(this._touchPointers)) {
      this._touchPointers.delete(id);
      rec.el.classList.remove('held');
      if (rec.action !== 'pause' && rec.action !== 'left' && rec.action !== 'right') {
        this.game.input.setTouch?.(rec.action, false);
      }
    }
    this._endTouchSteer();
  }

  _onTouchDown(e) {
    const el = e.target?.closest?.('[data-touch]');
    if (el) {
      e.preventDefault();
      const action = el.dataset.touch;
      if (this._touchPointers.has(e.pointerId)) this._onTouchUp(e);
      if (action === 'steer-mode') {
        this.cycleTouchSteerMode();
        this.game.audio.sfx?.('tab');
        return;
      }
      this._touchPointers.set(e.pointerId, { action, el });
      el.classList.add('held');
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (action === 'pause') { this.game._requestPause(); return; }
      if (action === 'left' || action === 'right') {
        // Button steering is digital full lock; clear any slider / wheel drag first.
        if (this._touchSteerDrag) this._endTouchSteer();
        this._setTouchSteer(action === 'right' ? 1 : -1);
        return;
      }
      this.game.input.setTouch?.(action, true);
      return;
    }
    // Steering slider / wheel: press on the track or wheel and slide.
    const surface = e.target?.closest?.('[data-steer-surface]');
    if (surface) {
      e.preventDefault();
      this._beginTouchSteer(e, surface);
    }
  }

  _onTouchMove(e) {
    const rec = this._touchSteerDrag;
    if (!rec || e.pointerId !== rec.pointerId) return;
    this._updateTouchSteer(e);
  }

  _onTouchUp(e) {
    const rec = this._touchPointers.get(e.pointerId);
    if (rec) {
      this._touchPointers.delete(e.pointerId);
      rec.el.classList.remove('held');
      if (rec.action !== 'pause' && rec.action !== 'left' && rec.action !== 'right') {
        this.game.input.setTouch?.(rec.action, false);
      }
    }
    this._endTouchSteer(e);
  }

  _beginTouchSteer(e, surface) {
    const kind = surface.dataset.steerSurface;
    // The slider panel is the touch target (bigger than the visible rail); steering is measured on the rail.
    const face = kind === 'slider' ? (surface.querySelector('.tc-slider-rail') || surface) : surface;
    const rect = face.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this._endTouchSteer();
    const rec = {
      pointerId: e.pointerId,
      kind,
      surface: face,
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      half: Math.max(1, rect.width / 2),
      prevAngle: 0,
      angle: 0,
      startSteer: this._lastTouchSteer || 0
    };
    rec.prevAngle = Math.atan2(e.clientY - rec.cy, e.clientX - rec.cx);
    this._touchSteerDrag = rec;
    face.classList.add('dragging');
    try { surface.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    this._updateTouchSteer(e);
  }

  _updateTouchSteer(e) {
    const rec = this._touchSteerDrag;
    if (!rec || e.pointerId !== rec.pointerId) return;
    if (rec.kind === 'wheel') {
      // Dragging the wheel clockwise (top of the rim to the right) steers right. Angles add up
      // from one move to the next, so the wheel keeps turning past half a turn without a jump.
      const angle = Math.atan2(e.clientY - rec.cy, e.clientX - rec.cx);
      const step = Math.atan2(Math.sin(angle - rec.prevAngle), Math.cos(angle - rec.prevAngle));
      rec.angle += step;
      rec.prevAngle = angle;
      this._setTouchSteer(rec.startSteer + rec.angle / TOUCH_WHEEL_MAX_RAD);
    } else {
      // Slider: the centre of the rail is straight ahead; each side is half of full lock.
      this._setTouchSteer((e.clientX - rec.cx) / rec.half);
    }
  }

  /** End the active slider / wheel drag and fall back to the held ◀ ▶ buttons, or centre. */
  _endTouchSteer(e) {
    const rec = this._touchSteerDrag;
    if (rec && e && e.pointerId !== undefined && e.pointerId !== rec.pointerId) return;
    if (rec) {
      rec.surface.classList.remove('dragging');
      this._touchSteerDrag = null;
    }
    this._syncTouchSteerFromButtons();
  }

  /** Steering follows a held ◀ ▶ button, otherwise it returns to 0 when nothing is held. */
  _syncTouchSteerFromButtons() {
    if (this._touchSteerDrag) return;
    const held = Array.from(this._touchPointers.values());
    const right = held.some((r) => r.action === 'right');
    const left = held.some((r) => r.action === 'left');
    const next = right && !left ? 1 : left && !right ? -1 : 0;
    if (next !== this._lastTouchSteer) this._setTouchSteer(next);
  }

  _onClick(e) {
    if ((this.loading || this.transitioning || this.splashing) && !this.saveGate) return;
    // Sliders handle their own drag input; a tap on one must not count as a +1 step.
    if (e.target.closest?.('input.setting-range')) return;
    const el = e.target.closest?.('[data-action]');
    if (!el || el.hasAttribute('disabled')) return;
    e.preventDefault();
    this._handleAction(el.dataset.action, el.dataset, el);
  }

  _handleAction(action, data, el) {
    const game = this.game;
    switch (action) {
      case 'enter': game.enterGame(); break;
      case 'menu': game.handleMainMenu(data.menu); break;
      case 'go-main': game.showMain(); break;
      case 'boot-enter': game.enterGame(); break;
      case 'cutscene-next': this.advanceCutscene(); break;
      case 'mission-type':
        // Choosing a race type loads the event section through the normal room transition.
        game.audio.sfx('confirm');
        game.openMissions(data.cat, null);
        break;
      case 'missions-back':
        game.audio.sfx('back');
        game.openRaceSelect(this.missionCategory === 'all' ? null : this.missionCategory);
        break;
      case 'mission-category': game.openMissions(data.cat, null); break;
      case 'select-mission':
        // Picking an event opens the garage with only the car classes the event allows.
        this.selectedMissionId = data.id;
        this._openMissionGarage();
        break;
      case 'garage-from-mission':
        this._openMissionGarage();
        break;
      case 'start-go':
        this.raceParent = { type: 'missions', category: this.missionCategory, missionId: this.selectedMissionId, trackId: null };
        game.launchMission(this.selectedMissionId);
        break;
      case 'start-back': this._closeStartOverlay(); break;
      case 'select-track': game.openTimeAttack(data.id); break;
      case 'launch-ta': {
        this.raceParent = { type: 'timeattack', category: null, missionId: null, trackId: this.selectedTrackId };
        game.launchTimeAttack(this.selectedTrackId);
        break;
      }
      case 'garage-from-ta':
        game.openGarage({ type: 'timeattack', category: null, missionId: null, trackId: this.selectedTrackId }, {});
        break;
      case 'garage-back': game.returnFromGarage(); break;
      case 'garage-filter': this._setGarageFilter(data.class); game.audio.sfx('tab'); break;
      case 'select-vehicle': {
        const id = data.id;
        const v = getVehicleView(this.save, id);
        if (!v) break;
        if (v.owned) {
          this.save.selectedVehicle = id;
          this.saveManagerSave();
          this.garagePreviewId = null;
          game.audio.sfx('positive');
        } else {
          this.garagePreviewId = id;
          game.audio.sfx('tab');
        }
        this._renderGarage(`vehicle:${id}`);
        game.syncShowroom(this.getGarageDisplayView(), 'garage');
        this._renderChrome();
        // In the event flow a picked (owned) car opens the big START overlay.
        if (v.owned && this._garageMission()) this._openStartOverlay(id);
        break;
      }
      case 'unlock-vehicle': {
        const res = game.unlockVehicle(data.id);
        if (res.ok) {
          this.garagePreviewId = null;
          this._renderGarage(`vehicle:${data.id}`);
          game.syncShowroom(this.getGarageDisplayView(), 'garage');
          this._renderChrome();
          const newView = getVehicleView(this.save, data.id);
          const rare = newView && ['S', 'SS', 'X', 'X+'].includes(newView.tier?.id);
          game.audio.sfx(rare ? 'rareUnlock' : 'unlock');
          this.toast(`${res.name} added to your garage. VPI ${res.vpi}.`, 'success');
          if (this._garageMission()) this._openStartOverlay(data.id);
        } else {
          game.audio.sfx('lock');
          this.toast(res.message, 'error');
        }
        break;
      }
      case 'select-paint': {
        const view = this.getGarageDisplayView();
        const paint = CONFIG.paints.find((p) => p.id === data.paint);
        if (!view || !paint) break;
        if (!view.owned) { game.audio.sfx('lock'); this.toast('Unlock this vehicle before changing its paint.', 'error'); break; }
        if (!isPaintUnlocked(this.save, view.id, paint)) { game.audio.sfx('lock'); this.toast(`${paint.name} unlocks at VXP level ${paint.level}.`, 'error'); break; }
        this.save.vehicles[view.id].paint = paint.id;
        this.saveManagerSave();
        game.audio.sfx('positive');
        this._renderGarage(`paint:${paint.id}`);
        game.syncShowroom(this.getGarageDisplayView(), 'garage');
        break;
      }
      case 'buy-upgrade': {
        const view = this.getGarageDisplayView();
        if (!view) break;
        const res = game.buyUpgrade(view.id, data.upgrade);
        if (res.ok) {
          game.audio.sfx('buy');
          this._renderGarage(`upgrade:${data.upgrade}`);
          game.syncShowroom(this.getGarageDisplayView(), 'garage');
          this._renderChrome();
          // Roll the VPI readouts from the old value to the new one; each step ticks.
          if (res.vpiAfter != null && res.vpiBefore != null && res.vpiAfter !== res.vpiBefore) {
            this._rollNumber(this.screenRoot.querySelector('.vpi-number'), res.vpiBefore, res.vpiAfter, { duration: 900 });
            this._rollNumber(this.screenRoot.querySelector('.garage-vpi-float b'), res.vpiBefore, res.vpiAfter, { duration: 900 });
          }
          this.toast(res.message, 'success');
        } else {
          game.audio.sfx('lock');
          this.toast(res.message, 'error');
        }
        break;
      }
      case 'toggle-compare': this.openCompare(); break;
      case 'cycle-compare': this._cycleCompare(Number(data.dir) || 1); break;
      case 'close-compare': this.closeCompare(); break;
      case 'records-tab':
        this.recordsTab = data.tab;
        this.showRecords(`rtab:${data.tab}`, true);
        game.audio.sfx('tab');
        break;
      case 'lb-cycle': this._cycleLeaderboard(data.field, Number(data.dir) || 1); break;
      case 'records-empty-cta': game.handleMainMenu(data.target); break;
      case 'settings-tab':
        this.settingsTab = data.tab;
        this.showSettings(`stab:${data.tab}`, true);
        game.audio.sfx('tab');
        break;
      case 'setting-adjust': this.adjustSetting(el, Number(data.dir) || 1); break;
      case 'remap-key': this.startRemap(data.keyAction); break;
      case 'reset-settings': game.resetSettings(); this.showSettings('setting:reset', true); this.toast('Settings restored to defaults.', 'success'); break;
      // VANTAGE 2.0 save gate (pre-splash legacy transfer) and save slot menu.
      case 'savegate-transfer': game.saveGateChoose('transfer'); break;
      case 'savegate-new': game.saveGateChoose('fresh'); break;
      case 'savegate-retry': game.saveGateRetry(); break;
      case 'savegate-continue': game.saveGateContinue(); break;
      case 'savegate-offline': game.saveGateOffline(); break;
      case 'slot-save': case 'slot-load': case 'slot-delete': {
        const id = data.slot;
        const op = action.split('-')[1];
        const confirm = this.slotConfirm;
        const info = game.saveManager.slotInfo(id);
        if (!info || info.active) break;
        if (!confirm || confirm.id !== id || confirm.op !== op) {
          if (op !== 'save' && !info.exists) { game.audio.sfx('lock'); this.toast(`${info.label} is empty.`, 'error'); break; }
          // Overwriting, loading and deleting need a second press to confirm. Saving into an empty slot is instant.
          if (!(op === 'save' && !info.exists)) {
            this.slotConfirm = { id, op };
            game.audio.sfx('tab');
            this.showSettings(`slot-confirm:${id}`, true);
            break;
          }
        }
        this.slotConfirm = null;
        if (op === 'save') {
          const res = game.saveManager.saveToSlot(id);
          if (res.ok) { game.audio.sfx('positive'); this.toast(`Progress saved to ${info.label}.`, 'success'); }
          else { game.audio.sfx('lock'); this.toast(res.reason || 'The slot could not be saved.', 'error', 4400); }
          this.showSettings(`slot-save:${id}`, true);
        } else if (op === 'load') {
          const res = game.saveManager.loadSlot(id);
          if (res.ok) {
            game.afterProfileChange();
            game.audio.sfx('positive');
            this.toast(`Loaded ${info.label}. It is now the active save.`, 'success', 3400);
            this.showSettings('stab:slots', true);
          } else {
            game.audio.sfx('lock');
            this.toast(res.reason || 'The slot could not be loaded.', 'error', 4400);
            this.showSettings(`slot-load:${id}`, true);
          }
        } else {
          const res = game.saveManager.deleteSlot(id);
          if (res.ok) { game.audio.sfx('confirm'); this.toast(`${info.label} deleted.`, 'success'); }
          else { game.audio.sfx('lock'); this.toast(res.reason || 'The slot could not be deleted.', 'error'); }
          this.showSettings(`stab:slots`, true);
        }
        break;
      }
      case 'slot-cancel': {
        const id = data.slot;
        const op = data.op || 'save';
        this.slotConfirm = null;
        game.audio.sfx('back');
        this.showSettings(`slot-${op}:${id}`, true);
        break;
      }
      case 'result-retry': game.retryLast(); break;
      case 'result-continue': game.returnToRaceParent('result'); break;
      case 'result-garage': game.openGarageFromResult(); break;
      case 'result-menu': game.showMain(); break;
      case 'pause-resume': game.resumeFromPause(); break;
      case 'pause-restart': game.restartFromPause(); break;
      case 'pause-quit': game.quitToRaceParent(); break;
      case 'credits-back': game.showMain(); break;
      default: break;
    }
  }

  saveManagerSave() { this.game.saveManager.save(); }

  // ---------------------------------------------------------------------------------------
  // Boot + main menu
  // ---------------------------------------------------------------------------------------
  /** Mount the React screen (BootScreen / MainMenu) on the screen root and commit it now. */
  _mountReact(element) {
    this._unmountReact();
    const root = createRoot(this.screenRoot);
    this._reactRoot = root;
    flushSync(() => { root.render(element); });
  }

  _unmountReact() {
    const root = this._reactRoot;
    if (!root) return;
    this._reactRoot = null;
    try { root.unmount(); } catch (err) { console.warn('[VANTAGE] Screen unmount failed.', err); }
  }

  showBoot() {
    this.hudActive = false;
    this._touchRoot = null;
    this.screen = 'boot';
    this.hideModals();
    const save = this.save;
    const view = getVehicleView(save, save.selectedVehicle);
    const touchUI = document.documentElement.classList.contains('touch-ui');
    this._mountReact(createElement(BootScreen, {
      touchUI,
      viewName: view ? view.name : null,
      // Without the opening splash there is nothing to wait for, so show the title at once.
      autoReveal: !document.getElementById('splash'),
      revealListen: (fn) => { this._bootRevealFn = fn; return () => { if (this._bootRevealFn === fn) this._bootRevealFn = null; }; }
    }));
    this._renderChrome();
    this.focus.refresh('boot:enter');
  }

  /** Called when the opening splash starts fading its black layer: settle the title into frame. */
  revealBoot() {
    if (this._bootRevealFn) this._bootRevealFn();
    else this.screenRoot?.querySelector('.boot-screen')?.classList.add('reveal');
  }

  // ---------------------------------------------------------------------------------------
  // First-mission story cutscene (fresh save, before the first event)
  // ---------------------------------------------------------------------------------------
  /** Show the narration screen: black with the first line, and the buildup track under it. */
  showCutscene() {
    this._unmountReact();
    this.hudActive = false;
    this.hudEl = null;
    this.hudRoot.innerHTML = '';
    this.hideModals();
    this.screen = 'cutscene';
    this.missionTypePicker = false;
    this.cutscene = { index: 0, phase: 'black', busy: false };
    this.root.classList.remove('is-hud', 'is-boot', 'hud-wait');
    const prompt = this._isTouchUI()
      ? 'TAP TO CONTINUE'
      : '<kbd>A</kbd><span class="cs-sep"></span><kbd>ENTER</kbd> CONTINUE';
    this.screenRoot.innerHTML = `
      <section class="screen cutscene-screen active" aria-live="polite">
        <div class="cs-backdrop" aria-hidden="true"></div>
        <div class="cs-shade" aria-hidden="true"></div>
        <div class="cs-bars" aria-hidden="true"></div>
        <button class="cutscene-advance" type="button" data-focus data-focus-key="cutscene:next" data-action="cutscene-next" data-help="Press A or ENTER to continue." aria-label="Continue">
          <span class="cs-line" id="cs-line"></span>
          <span class="cs-prompt" id="cs-prompt">${prompt}</span>
        </button>
        <div class="cs-preload" id="cs-preload" aria-hidden="true">
          <span class="cs-preload-spin"></span>
          <span class="cs-preload-text">PREPARING TRACK</span>
        </div>
      </section>`;
    this._csBackdrop = this.screenRoot.querySelector('.cs-backdrop');
    this._csLine = document.getElementById('cs-line');
    this._csPreload = document.getElementById('cs-preload');
    this._renderCutsceneLine();
    this._renderChrome();
    this.focus.refresh('cutscene:next');
    this.game.audio.playCutsceneBuildup();
  }

  _renderCutsceneLine() {
    const c = this.cutscene;
    const el = this._csLine;
    if (!c || !el) return;
    el.textContent = CUTSCENE_LINES[c.index] || '';
    el.classList.remove('in');
    void el.offsetWidth; // restart the line fade-in
    el.classList.add('in');
  }

  /** Next: advance one line. First Next fades into the dark-room B-roll, last Next cuts to the race. */
  advanceCutscene() {
    const c = this.cutscene;
    if (this.screen !== 'cutscene' || !c || c.busy) return;
    if (c.index >= CUTSCENE_LINES.length - 1) {
      c.busy = true;
      this.game.startFirstMissionCutscene();
      return;
    }
    c.index++;
    // Second half reached: build the first event in the background so the last Next cuts straight to it.
    if (c.index === CUTSCENE_PRELOAD_INDEX) this.game.prepareStoryRace();
    if (c.index === 1) this._cutsceneFadeToScene();
    else if (c.index === CUTSCENE_LINES.length - 1) this._cutsceneFadeToBlack();
    this._renderCutsceneLine();
  }

  /** Bottom-right story indicator: fades in softly when the second half of the narration starts. */
  showCutscenePreload() {
    const el = this._csPreload;
    if (!el || !el.isConnected) return;
    el.classList.remove('ready');
    void el.offsetWidth; // start the fade-in from hidden
    el.classList.add('on');
  }

  /** The background preload finished (or failed): fade the indicator away. */
  finishCutscenePreload() {
    const el = this._csPreload;
    if (!el) return;
    el.classList.remove('on');
    el.classList.add('ready');
  }

  _cutsceneFadeToScene() {
    const c = this.cutscene;
    const bd = this._csBackdrop;
    if (!c || !bd) return;
    c.phase = 'broll';
    bd.style.transition = `opacity ${CUTSCENE_FADE_IN_MS}ms ease`;
    bd.style.opacity = '0';
  }

  _cutsceneFadeToBlack() {
    const c = this.cutscene;
    const bd = this._csBackdrop;
    if (!c || !bd) return;
    c.phase = 'black';
    bd.style.transition = `opacity ${CUTSCENE_FADE_BLACK_MS}ms cubic-bezier(.45, 0, .25, 1)`;
    bd.style.opacity = '1';
  }

  _mainViewProps() {
    const save = this.save;
    const view = getVehicleView(save, save.selectedVehicle) || getAllVehicleViews(save)[0];
    const profileLevel = getXPInfo(save.stats.totalVxp || 0);
    const next = nextTier(view.vpi);
    const xpProgress = Math.max(0, Math.min(1, Number(view.xpInfo.progress) || 0));
    return {
      view: {
        name: view.name,
        className: view.classInfo.name,
        tier: { id: view.tier.id, color: view.tier.color },
        vpi: view.vpi,
        xpProgress,
        xpLevel: view.xpInfo.level,
        xpName: view.xpInfo.name,
        licenceLevel: profileLevel.level,
        credits: formatScore(save.credits),
        nextText: next ? `${next.min - view.vpi} VPI TO TIER ${next.id}` : 'MAXIMUM PERFORMANCE TIER'
      },
      focusListen: (cb) => { this._mainFocusCb = cb; return () => { if (this._mainFocusCb === cb) this._mainFocusCb = null; }; },
      typeFocusListen: (cb) => { this._mainTypeCb = cb; return () => { if (this._mainTypeCb === cb) this._mainTypeCb = null; }; }
    };
  }

  /** Ignore a synthetic hover under the resting cursor, so a freshly opened menu keeps its default focus. */
  _armHoverGate() {
    const lp = this._lastPointer;
    this._hoverGate = lp && lp.x != null ? { x: lp.x, y: lp.y } : null;
  }

  _categoryMissions(category) {
    return MISSIONS.filter((m) => m.category === category).map((m) => this.game.missionManager.getMissionView(m));
  }

  /** Lead event of a mission type: first unlocked event, else the first one. Its circuit is the type preview. */
  getMissionTypePreviewMission(category) {
    const list = this._categoryMissions(category);
    return list.find((m) => m.unlocked) || list[0] || null;
  }

  _raceSelectProps(highlighted) {
    const save = this.save;
    const vehicle = getVehicleView(save, save.selectedVehicle) || getVehicleView(save, 'falcon_s');
    const mm = this.game.missionManager;
    const categories = CATEGORY_KEYS.map((cat) => {
      const meta = CONFIG.categories[cat];
      const list = this._categoryMissions(cat);
      const lead = this.getMissionTypePreviewMission(cat) || list[0];
      const track = TRACK_BY_ID[lead.track];
      const mini = getMiniPath(track.id);
      let ready = 0;
      let done = 0;
      let locked = 0;
      const events = list.map((m) => {
        const elig = mm.checkEligibility(m, vehicle);
        if (elig.eligible) ready++;
        if (!m.unlocked) locked++;
        if (m.progress.rewardRank || m.progress.completions) done++;
        return {
          id: m.id,
          name: m.name,
          track: TRACK_BY_ID[m.track].name,
          accent: TRACK_BY_ID[m.track].accent,
          locked: !m.unlocked,
          eligible: elig.eligible,
          medalId: m.progress.rewardRank ? m.progress.bestMedal : null,
          medalLabel: m.progress.rewardRank ? medalWord(m.progress.bestMedal) : null
        };
      });
      const trackNames = [...new Set(list.map((m) => TRACK_BY_ID[m.track].name))];
      return {
        id: cat,
        label: meta.label,
        short: meta.short,
        description: meta.description,
        accent: track.accent,
        count: list.length,
        ready,
        done,
        locked,
        events,
        tracksLine: trackNames.join(' / '),
        preview: {
          trackId: track.id,
          trackName: track.name,
          subtitle: track.subtitle,
          atmosphere: track.atmosphere,
          laps: track.laps,
          lengthM: Math.round(mini.length),
          mini: { d: mini.d, start: mini.start }
        }
      };
    });
    return {
      categories,
      highlighted,
      touch: this._isTouchUI(),
      vehicleName: vehicle.name,
      eventsDone: save.stats.missionsCompleted || 0,
      eventsTotal: MISSIONS.length,
      medals: { gold: save.stats.gold || 0, silver: save.stats.silver || 0, bronze: save.stats.bronze || 0 }
    };
  }

  showMain() {
    this.hudActive = false;
    this.screen = 'main';
    this.missionTypePicker = false;
    this.game.cancelMissionTypePreview();
    this.hideModals();
    this.garageReturn = null;
    this.garagePreviewId = null;
    // Keep Play focused on entry: ignore a synthetic hover under the resting cursor.
    this._armHoverGate();
    const save = this.save;
    const view = getVehicleView(save, save.selectedVehicle) || getAllVehicleViews(save)[0];
    this.game.syncShowroom(view, 'menu');
    this._mountReact(createElement(MainMenu, { ...this._mainViewProps(), raceSelect: null }));
    this._renderChrome();
    this.focus.refresh('main:play');
  }

  /**
   * Race select, shown inside the main menu with no room transition: every mission type on
   * screen as a big button with a preview, the live 3D race preview in the middle. Choosing a
   * type loads its event section (Missions room) through the normal transition.
   */
  openRaceSelect(preset = null) {
    this.hudActive = false;
    this.screen = 'main';
    this.hideModals();
    this.garageReturn = null;
    this.garagePreviewId = null;
    this.missionTypePicker = true;
    const cat = (preset && CATEGORY_KEYS.includes(preset))
      ? preset
      : (this.missionTypeFocus && CATEGORY_KEYS.includes(this.missionTypeFocus)) ? this.missionTypeFocus : CATEGORY_KEYS[0];
    this.missionTypeFocus = cat;
    this._armHoverGate();
    this._mountReact(createElement(MainMenu, { ...this._mainViewProps(), raceSelect: this._raceSelectProps(cat) }));
    this._renderChrome();
    this.game.syncMissionTypePreview(cat, true);
    this.focus.refresh(`mtype:${cat}`);
  }

  /** Keyboard / controller / hover focus moved to another race type: update the info panel and 3D preview. */
  _onMissionTypeFocus(cat) {
    if (!this.missionTypePicker || this.missionTypeFocus === cat || !CATEGORY_KEYS.includes(cat)) return;
    this.missionTypeFocus = cat;
    if (this._mainTypeCb) this._mainTypeCb(cat);
    this.game.syncMissionTypePreview(cat);
  }

  // ---------------------------------------------------------------------------------------
  // Missions
  // ---------------------------------------------------------------------------------------
  /** Keyboard / controller / hover focus moved to another event card: update the briefing and preview. */
  _onMissionFocus(missionId) {
    if (this.screen !== 'missions' || !missionId || this.selectedMissionId === missionId) return;
    if (!this._missionList().some((m) => m.id === missionId)) return;
    this.selectedMissionId = missionId;
    this.showMissions(`mission:${missionId}`, true);
  }

  /**
   * Pick the highlighted event: the garage opens with only the car classes the event allows,
   * so the next A press selects a car. Locked events stay here and explain why.
   */
  _openMissionGarage() {
    const game = this.game;
    const m = game.missionManager.getMission(this.selectedMissionId);
    if (!m) return;
    if (!game.missionManager.isUnlocked(m)) {
      game.audio.sfx('lock');
      this.toast(game.missionManager.getUnlockReason(m), 'error', 3600);
      return;
    }
    game.audio.sfx('confirm');
    game.openGarage({ type: 'missions', category: this.missionCategory, missionId: m.id }, {});
  }

  prepareMissionContext(category = 'all', missionId = null) {
    this.missionCategory = (category === 'all' || CATEGORY_KEYS.includes(category)) ? category : 'all';
    const list = this._missionList();
    if (!list.length) {
      this.missionCategory = 'all';
    }
    const all = this._missionList();
    if (missionId && all.some((m) => m.id === missionId)) this.selectedMissionId = missionId;
    else if (!this.selectedMissionId || !all.some((m) => m.id === this.selectedMissionId)) {
      const unlocked = all.find((m) => m.unlocked) || all[0];
      this.selectedMissionId = unlocked?.id || null;
    }
  }

  _missionList() {
    return MISSIONS
      .filter((m) => this.missionCategory === 'all' || m.category === this.missionCategory)
      .map((m) => this.game.missionManager.getMissionView(m));
  }

  _briefingFor(mission) {
    const view = getVehicleView(this.save, this.save.selectedVehicle) || getVehicleView(this.save, 'falcon_s');
    return { view, eligibility: this.game.missionManager.checkEligibility(mission, view) };
  }

  _missionCard(m, selected) {
    const track = TRACK_BY_ID[m.track];
    const mm = this.game.missionManager;
    const best = m.progress.best !== null && m.progress.best !== undefined ? formatThreshold(m.progress.best, m.scoreType) : null;
    const locked = !m.unlocked;
    const req = m.vehicleRestrictions || {};
    let vpiText = 'ANY VPI';
    if (req.minimumVPI != null && req.maximumVPI != null) vpiText = `VPI ${req.minimumVPI}–${req.maximumVPI}`;
    else if (req.minimumVPI != null) vpiText = `VPI ${req.minimumVPI}+`;
    else if (req.maximumVPI != null) vpiText = `VPI ≤ ${req.maximumVPI}`;
    const classText = req.vehicleId ? VEHICLE_BY_ID[req.vehicleId]?.name : (req.classes?.length ? req.classes.map(classLabel).join(' / ') : 'Open class');
    const sideText = !m.progress.rewardRank && best ? `BEST ${best}` : (!m.progress.rewardRank && m.audio ? (MUSIC_BY_ID[m.audio]?.bpmLabel || `${MUSIC_BY_ID[m.audio]?.bpm || '—'} BPM`) : '');
    return `
      <button class="mission-card ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}" style="--accent:${track.accent}" data-focus data-focus-key="mission:${m.id}" data-action="select-mission" data-id="${m.id}" data-help="${escapeHTML(m.name)} — ${escapeHTML(CONFIG.categories[m.category].label)}. ${escapeHTML(m.unlocked ? (m.description || '') : m.lockReason)} ${m.unlocked ? 'Press A or click to pick your car for this event.' : ''}">
        <span class="mc-rail"></span>
        <span class="mc-top">
          ${categoryBadge(m.category)}
          <span class="mc-cat">${categoryLabel(m.category)}</span>
          ${diffPips(m.difficulty)}
          <span class="mc-top-right">${sideText ? `<span class="mc-best">${sideText}</span>` : ''}${m.exclusive ? '<span class="excl-chip" style="--accent:#ff5a6e">EXCLUSIVE</span>' : ''}${locked ? '<span class="lock-chip">LOCKED</span>' : ''}${m.progress.rewardRank ? `<span class="done-chip">${medalDot(m.progress.bestMedal)} ${medalWord(m.progress.bestMedal)}</span>` : ''}</span>
        </span>
        <strong class="mc-name">${escapeHTML(m.name)}</strong>
        <span class="mc-meta"><span>${escapeHTML(track.name)}</span><i></i><span>${escapeHTML(classText)}</span><i></i><span>${vpiText}</span></span>
      </button>`;
  }

  _briefingMarkup(mission, view, eligibility) {
    const mm = this.game.missionManager;
    const track = TRACK_BY_ID[mission.track];
    const req = mission.vehicleRestrictions || {};
    const reasonKinds = new Set(eligibility.reasons.map((r) => r.kind));
    const classText = req.classes?.length ? req.classes.map(classLabel).join(' / ') : 'Any class';
    const vpiText = req.minimumVPI != null && req.maximumVPI != null ? `${req.minimumVPI} – ${req.maximumVPI}`
      : req.minimumVPI != null ? `${req.minimumVPI} or higher`
      : req.maximumVPI != null ? `Up to ${req.maximumVPI}` : 'Any VPI';
    const music = mission.audio ? MUSIC_BY_ID[mission.audio] : null;
    const musicStats = music ? (() => {
      const metre = buildMetre(music, mission);
      const m0 = metre.measures[0] || { pulses: 4, den: 4, bpm: mission.bpm || music.bpm || 120, startTime: 0, endTime: 0 };
      const usesTimeline = Array.isArray(music.timeline) && music.timeline.length > 0;
      let sigChanges = 0;
      const sigs = new Set();
      const bpms = [];
      for (const m of metre.measures) if (!bpms.includes(m.bpm)) bpms.push(m.bpm);
      bpms.sort((a, b) => a - b);
      if (usesTimeline) {
        for (let i = 0; i < music.timeline.length; i++) {
          const s = music.timeline[i].sig.join('/');
          sigs.add(s);
          if (i && s !== music.timeline[i - 1].sig.join('/')) sigChanges++;
        }
      }
      const bpmLabel = music.bpmLabel || (bpms.length > 1 ? `${bpms[0]}–${bpms[bpms.length - 1]} BPM` : `${bpms[0] || mission.bpm || music.bpm} BPM`);
      return {
        num: m0.pulses, den: m0.den, beatMs: (60 / m0.bpm) * (4 / m0.den) * 1000,
        measureMs: (m0.endTime - m0.startTime) * 1000, measures: metre.measures.length, total: metre.duration * 1000,
        artist: music.title, usesTimeline, signatureCount: sigs.size, sigChanges, bpmLabel
      };
    })() : null;
    const unmetClass = reasonKinds.has('class') || reasonKinds.has('vehicle');
    const unmetVpi = reasonKinds.has('vpi_min') || reasonKinds.has('vpi_max');
    const unmetUnlock = reasonKinds.has('unlock');
    const accessText = mission.unlock?.completedMissions ? `Complete ${mission.unlock.completedMissions} missions` : 'Open to all';
    const scoreName = scoreLabel(mission.scoreType);
    return `
      <div class="briefing-head">
        <div><span class="eyebrow">EVENT BRIEFING</span><h3>${escapeHTML(mission.name)}</h3></div>
        <div class="brief-tags">${categoryBadge(mission.category)}${mission.exclusive ? '<span class="excl-chip" style="--accent:#ff5a6e">FRAUD LAYER ONLY</span>' : ''}${mission.progress.rewardRank ? `<span class="done-chip">${medalDot(mission.progress.bestMedal)} ${medalWord(mission.progress.bestMedal)}</span>` : ''}${diffPips(mission.difficulty)}</div>
      </div>
      <p class="brief-desc">${escapeHTML(mission.description)}</p>
      <div class="brief-facts brief-facts-8">
        <div><small>CIRCUIT</small><b>${escapeHTML(track.name)}</b></div>
        <div><small>FORMAT</small><b>${mission.category === 'music_rally' ? `${musicStats?.measures || 0} measures` : `${mission.laps} lap${mission.laps === 1 ? '' : 's'}`}</b></div>
        <div><small>SCORING</small><b>${scoreName}</b></div>
        <div><small>DIFFICULTY</small><b style="color:${CONFIG.difficulty[mission.difficulty].color}">${CONFIG.difficulty[mission.difficulty].label}</b></div>
        <div class="${unmetClass ? 'unmet' : ''}"><small>CLASS</small><b>${escapeHTML(req.vehicleId ? VEHICLE_BY_ID[req.vehicleId]?.name || 'Specific vehicle' : classText)}</b></div>
        <div class="${unmetVpi ? 'unmet' : ''}"><small>VPI WINDOW</small><b>${escapeHTML(vpiText)}</b></div>
        <div class="${unmetUnlock ? 'unmet' : ''}"><small>ACCESS</small><b>${escapeHTML(mission.unlocked ? 'Unlocked' : (mission.lockReason || accessText))}</b></div>
        <div><small>RECOMMENDED VPI</small><b>${mission.recommendedVPI != null ? mission.recommendedVPI : '—'}</b></div>
      </div>
      <div class="elig-box ${eligibility.eligible ? 'ok' : 'bad'}">
        <div class="elig-title"><span class="elig-dot"></span>${eligibility.eligible ? 'VEHICLE ELIGIBLE' : 'ENTRY BLOCKED'}</div>
        ${eligibility.eligible
          ? `<p><b>${escapeHTML(view.name)}</b> • ${view.classInfo.name} class • VPI ${view.vpi} (${view.tier.id}) meets all requirements.</p>`
          : `<p><b>${escapeHTML(view.name)}</b> cannot enter this event yet.</p><ul>${eligibility.reasons.map((r) => `<li><b>${escapeHTML(r.title)}</b> — ${escapeHTML(r.detail)}</li>`).join('')}</ul>`}
      </div>
      <div class="medal-panel medal-strip">
        <div class="medal-panel-title"><span>MEDAL TARGETS // ${scoreName}</span><span>${mission.progress.rewardRank ? `${medalWord(mission.progress.bestMedal)} • ${mission.progress.completions || 0} FINISH${mission.progress.completions === 1 ? '' : 'ES'}` : `BASE ${formatScore(mission.vxp || 60)} VXP`}</span></div>
        <div class="medal-cols">
          <div><span>${medalDot('bronze')}<b>BRONZE</b></span><strong>${formatThreshold(mission.medals.bronze, mission.scoreType)}</strong><em>${formatScore(mission.rewards.bronze)} CR</em></div>
          <div><span>${medalDot('silver')}<b>SILVER</b></span><strong>${formatThreshold(mission.medals.silver, mission.scoreType)}</strong><em>${formatScore(mission.rewards.silver)} CR</em></div>
          <div><span>${medalDot('gold')}<b>GOLD</b></span><strong>${formatThreshold(mission.medals.gold, mission.scoreType)}</strong><em>${formatScore(mission.rewards.gold)} CR</em></div>
        </div>
      </div>
      ${music ? `
      <div class="music-box music-box-compact">
        <div class="music-box-head"><span class="eyebrow">SOUNDTRACK // MUSIC RALLY</span><span class="bpm-badge">${musicStats.bpmLabel}</span></div>
        <div class="music-stats">
          ${musicStats.usesTimeline ? `
          <div><small>TIME SIGNATURES</small><b>${musicStats.signatureCount}</b></div>
          <div><small>SIG CHANGES</small><b>${musicStats.sigChanges}</b></div>
          <div><small>MEASURES</small><b>${musicStats.measures}</b></div>
          <div><small>RALLY LENGTH</small><b>${formatTime(musicStats.total).replace(/^00:/, '').split('.')[0]}</b></div>` : `
          <div><small>TIME SIGNATURE</small><b>${musicStats.num} / ${musicStats.den}</b></div>
          <div><small>BEAT</small><b>${musicStats.beatMs.toFixed(2)} ms</b></div>
          <div><small>MEASURE</small><b>${(musicStats.measureMs / 1000).toFixed(3)} s</b></div>
          <div><small>RALLY LENGTH</small><b>${formatTime(musicStats.total).replace(/^00:/, '')}</b></div>`}
        </div>
        ${music.supplied === false
          ? `<div class="notice warn"><b>Soundtrack not supplied yet.</b> Put the song at <code>public/${escapeHTML(music.files?.[0] || music.file || '')}</code> (or <code>.mp3</code>). Until then the rally runs on a live beat clock at the configured BPM.</div>`
          : musicStats.usesTimeline
            ? `<div class="notice"><b>Live audio:</b> the supplied song plays in sync with a beat grid measured from its MIDI file (${musicStats.signatureCount} time signatures, ${musicStats.sigChanges} changes, tempo ${escapeHTML(musicStats.bpmLabel)}). The beat strip in the HUD follows every change.</div>`
            : '<div class="notice"><b>Live audio:</b> the supplied song is preloaded at boot and plays in sync with the beat grid.</div>'}
      </div>` : ''}
        <div class="brief-actions">
        <button class="btn primary ${mission.unlocked ? '' : 'blocked'}" data-focus data-focus-key="brief:car" data-action="garage-from-mission" data-help="${mission.unlocked ? 'Open the garage with the car classes this event allows.' : 'This event is still locked. Check the access row.'}">
          <span>${mission.unlocked ? 'CHOOSE CAR' : 'EVENT LOCKED'}</span><span class="btn-arrow">→</span>
        </button>
      </div>`;
  }

  _missionMarkup() {
    const list = this._missionList();
    let mission = list.find((m) => m.id === this.selectedMissionId) || list[0];
    if (!mission) return '';
    this.selectedMissionId = mission.id;
    const { view, eligibility } = this._briefingFor(mission);
    const track = TRACK_BY_ID[mission.track];
    const mm = this.game.missionManager;
    return `
      <section class="screen mission-screen active">
        <div class="screen-head compact">
          <div><span class="eyebrow">EVENT SELECT // ${this.missionCategory === 'all' ? 'ALL TYPES' : escapeHTML(categoryLabel(this.missionCategory).toUpperCase())}</span><h2>${this.missionCategory === 'all' ? 'EVENTS' : escapeHTML(categoryLabel(this.missionCategory).toUpperCase())}</h2></div>
          <div class="head-side">
            <div class="head-stats">
              <div><small>EVENTS DONE</small><b>${this.save.stats.missionsCompleted || 0} <span>/ ${MISSIONS.length}</span></b></div>
              <div><small>GOLD</small><b>${this.save.stats.gold || 0}</b></div>
              <div><small>SILVER</small><b>${this.save.stats.silver || 0}</b></div>
              <div><small>BRONZE</small><b>${this.save.stats.bronze || 0}</b></div>
            </div>
            <button class="tab-chip back-chip" data-focus data-focus-key="missions:back" data-action="missions-back" data-help="Go back to the race type selection.">← RACE TYPES</button>
          </div>
        </div>
        <div class="category-tabs">
          <button class="tab-chip ${this.missionCategory === 'all' ? 'active' : ''}" data-focus data-focus-key="mcat:all" data-action="mission-category" data-cat="all" data-help="Show every event in the browser.">ALL</button>
          ${CATEGORY_KEYS.map((cat) => `<button class="tab-chip ${this.missionCategory === cat ? 'active' : ''}" data-focus data-focus-key="mcat:${cat}" data-action="mission-category" data-cat="${cat}" data-help="${escapeHTML(CONFIG.categories[cat].description)}">${CONFIG.categories[cat].label}</button>`).join('')}
        </div>
        <div class="mission-layout">
          <div class="mission-list scroll-area">
            ${list.map((m) => this._missionCard(m, m.id === mission.id)).join('')}
          </div>
          <div class="preview-window">
            <div class="preview-tag"><span class="live-dot"></span>LIVE 3D TRACK PREVIEW</div>
            <div class="track-hud glass" style="--accent:${track.accent}">
              ${miniSvg(track.id)}
              <div><span class="eyebrow">${escapeHTML(track.subtitle)}</span><b>${escapeHTML(track.name)}</b><small>${Math.round(getMiniPath(track.id).length)} m • ${track.laps} laps • ${track.atmosphere}</small></div>
            </div>
          </div>
          <aside class="briefing glass scroll-area">
            ${this._briefingMarkup(mission, view, eligibility)}
          </aside>
        </div>
      </section>`;
  }

  showMissions(preferredKey = null, preserveFocus = false) {
    this.hudActive = false;
    this.screen = 'missions';
    this.missionTypePicker = false;
    this.game.cancelMissionTypePreview();
    this.hideModals();
    // Re-evaluate category list in case profile completion unlocks changed.
    const list = this._missionList();
    if (!list.some((m) => m.id === this.selectedMissionId)) this.selectedMissionId = list[0]?.id;
    this._unmountReact();
    this.screenRoot.innerHTML = this._missionMarkup();
    this._renderChrome();
    this.game.syncMissionPreview();
    const key = preferredKey || (preserveFocus ? this.focus.captureKey() : null);
    this.focus.refresh(key || `mission:${this.selectedMissionId}`);
    if (!key) this.focus.refresh(`mission:${this.selectedMissionId}`);
  }

  // ---------------------------------------------------------------------------------------
  // Garage
  // ---------------------------------------------------------------------------------------
  getGarageDisplayView() {
    const save = this.save;
    if (this.garagePreviewId) {
      const v = getVehicleView(save, this.garagePreviewId);
      if (v && !v.owned) return v;
    }
    return getVehicleView(save, save.selectedVehicle) || getAllVehicleViews(save)[0];
  }

  /** Mission the garage is serving (opened from an event card), or null for a free garage visit. */
  _garageMission() {
    const ret = this.garageReturn;
    if (!ret || ret.type !== 'missions' || !ret.missionId) return null;
    return this.game.missionManager.getMission(ret.missionId);
  }

  /** Car classes a mission allows, or null for an open-class event. */
  _missionClassFilter(mission) {
    const r = mission?.vehicleRestrictions || {};
    if (r.vehicleId) {
      const v = VEHICLE_BY_ID[r.vehicleId];
      return v ? [v.class] : null;
    }
    if (Array.isArray(r.classes) && r.classes.length) {
      const ids = r.classes.filter((c) => CLASS_BY_ID[c]);
      return ids.length ? ids : null;
    }
    return null;
  }

  /** Class tabs the garage shows: only the allowed classes for an event, otherwise ALL + every class. */
  _garageTabIds() {
    const ids = ['all', ...VEHICLE_CLASSES.map((c) => c.id)];
    const allowed = this._missionClassFilter(this._garageMission());
    return allowed ? ids.filter((id) => allowed.includes(id)) : ids;
  }

  /** Every car the garage may list here: all cars, or only the ones an event's class / vehicle rule allows. */
  _garageBaseList() {
    let list = getAllVehicleViews(this.save);
    const mission = this._garageMission();
    if (!mission) return list;
    const req = mission.vehicleRestrictions || {};
    if (req.vehicleId) list = list.filter((v) => v.id === req.vehicleId);
    else if (Array.isArray(req.classes) && req.classes.length) list = list.filter((v) => req.classes.includes(v.classId));
    return list;
  }

  _garageList() {
    return this._garageBaseList().filter((v) => this.garageFilter === 'all' || v.classId === this.garageFilter);
  }

  /** Best car to show in the current list: owned and eligible first, then any owned car, then any car. */
  _pickGarageView(list) {
    const mission = this._garageMission();
    const mm = this.game.missionManager;
    return list.find((v) => v.owned && (!mission || mm.checkEligibility(mission, v).eligible))
      || list.find((v) => v.owned) || list[0] || null;
  }

  _setGarageFilter(classId) {
    const tabs = this._garageTabIds();
    const prev = this.garageFilter;
    this.garageFilter = tabs.includes(classId) ? classId : tabs[0];
    const list = this._garageList();
    const current = this.getGarageDisplayView();
    if (list.length && current && !list.some((v) => v.id === current.id)) {
      const pick = this._pickGarageView(list);
      if (pick.owned) {
        this.save.selectedVehicle = pick.id;
        this.garagePreviewId = null;
        this.saveManagerSave();
      } else {
        this.garagePreviewId = pick.id;
      }
    }
    this._renderGarage(prev === this.garageFilter ? `gfilter:${this.garageFilter}` : `vehicle:${this.getGarageDisplayView().id}`);
    this.game.syncShowroom(this.getGarageDisplayView(), 'garage');
    this._renderChrome();
  }

  _garageVehicleCard(v, displayId) {
    const active = this.save.selectedVehicle === v.id && v.owned;
    const mission = this._garageMission();
    const elig = mission ? this.game.missionManager.checkEligibility(mission, v) : null;
    const state = !v.owned
      ? `LOCKED • ${formatScore(v.unlockCost)} CR`
      : elig ? (elig.eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE')
        : active ? 'ACTIVE' : v.id === displayId ? 'PREVIEW' : 'IN GARAGE';
    const stateCls = v.owned && elig ? (elig.eligible ? ' ok' : ' bad') : '';
    const helpTail = !v.owned ? `Locked. Unlock for ${formatScore(v.unlockCost)} credits.`
      : elig ? (elig.eligible ? 'Eligible for this event. Press A or click to confirm this car.' : `Not eligible: ${elig.reasons.map((r) => r.title).join(', ')}. Press A or click to choose it anyway and see what blocks it.`)
        : (v.tagline || '');
    return `
      <button class="vehicle-card ${v.id === displayId ? 'selected' : ''} ${active ? 'active' : ''} ${v.owned ? '' : 'locked'}" style="--tier:${v.tier.color};--accent:${v.classInfo.accent}" data-focus data-focus-key="vehicle:${v.id}" data-action="select-vehicle" data-id="${v.id}" data-help="${escapeHTML(v.name)} — ${v.classInfo.name} class. VPI ${v.vpi}, tier ${v.tier.id}. ${escapeHTML(helpTail)}">
        <span class="vc-top"><strong>${escapeHTML(v.name)}</strong>${tierBadge(v.tier)}</span>
        <span class="vc-mid"><span>${v.classInfo.name.toUpperCase()} CLASS</span><i></i><span>VPI ${v.vpi}</span></span>
        <span class="vc-bot">
          <span>VXP LV ${v.xpInfo.level} — ${v.xpInfo.name.toUpperCase()}</span>
          <span class="vc-state${stateCls}">${state}</span>
        </span>
      </button>`;
  }

  _garagePanelMarkup(v) {
    const save = this.save;
    const next = nextTier(v.vpi);
    const mission = this._garageMission();
    const elig = mission ? this.game.missionManager.checkEligibility(mission, v) : null;
    const profileRows = PROFILE_KEYS.map((key) => {
      const val = v.profile[key];
      const baseVal = v.baseProfile[key];
      const delta = val - baseVal;
      const deltaHtml = delta > 0.6 ? `<em class="up-delta">+${delta.toFixed(0)}</em>` : '';
      return `<div class="stat-row"><span class="stat-label">${PROFILE_LABELS[key]}</span><span class="stat-track"><i style="width:${clamp(val, 0, 100).toFixed(1)}%"></i></span><b>${val.toFixed(0)}</b>${deltaHtml}</div>`;
    }).join('');
    const paintButtons = CONFIG.paints.map((p) => {
      const unlocked = isPaintUnlocked(save, v.id, p);
      const active = v.paintId === p.id;
      return `<button class="paint-swatch ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" style="--sw:${p.hex};--sw-metal:${p.metalness}" data-focus data-focus-key="paint:${p.id}" data-action="select-paint" data-paint="${p.id}" aria-label="${escapeHTML(p.name)}${unlocked ? '' : ` (unlocks at VXP level ${p.level})`}" data-help="${escapeHTML(p.name)} — ${unlocked ? 'Available for this vehicle.' : `Unlocks when this vehicle reaches VXP level ${p.level}.`}"><span></span>${unlocked ? '' : `<small>L${p.level}</small>`}</button>`;
    }).join('');
    const upgradeKeys = Object.keys(CONFIG.upgrades);
    const upgradeButtons = upgradeKeys.map((cat) => {
      const cfg = CONFIG.upgrades[cat];
      const level = v.upgrades[cat] || 0;
      const maxed = level >= cfg.maxLevel;
      const cost = maxed ? 0 : upgradeCost(v.base, cat, level);
      const afford = save.credits >= cost;
      const e = cfg.effect;
      const effectBits = Object.entries(e).map(([k, val]) => {
        const names = { accel: 'Accel', powerPct: 'Power', topSpeedPct: 'Top speed', steeringResponse: 'Response', grip: 'Grip', braking: 'Braking', driftGrip: 'Drift grip', steeringSensitivity: 'Steer', mass: 'Mass', massPct: 'Mass', downforce: 'Downforce', dragPct: 'Drag', driftStrength: 'Drift angle', driftInit: 'Drift entry' };
        const pct = k.endsWith('Pct');
        const vnum = pct ? `${val > 0 ? '+' : ''}${(val * 100).toFixed(1)}%` : `${val > 0 ? '+' : ''}${val}`;
        return `${names[k] || k} ${vnum}`;
      }).join(', ');
      return `
        <button class="upgrade-btn ${maxed ? 'maxed' : ''} ${!afford && !maxed ? 'short' : ''}" data-focus data-focus-key="upgrade:${cat}" data-action="buy-upgrade" data-upgrade="${cat}" data-help="${escapeHTML(cfg.name)} stage ${level}/${cfg.maxLevel}. ${maxed ? 'Fully upgraded.' : `Costs ${formatScore(cost)} credits.`} Each stage: ${escapeHTML(effectBits)}.">
          <span class="up-name">${cfg.name}</span>
          <span class="up-pips">${Array.from({ length: cfg.maxLevel }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</span>
          <span class="up-cost">${maxed ? 'MAX' : `${formatScore(cost)} CR`}</span>
        </button>`;
    }).join('');

    return `
      <div class="panel-scroll-top">
        ${elig ? `<div class="garage-elig ${elig.eligible ? 'ok' : 'bad'}">
          <div class="ge-title"><span class="elig-dot"></span>${elig.eligible ? 'ELIGIBLE FOR THIS EVENT' : 'NOT ELIGIBLE FOR THIS EVENT'}</div>
          ${elig.eligible
            ? `<p><b>${escapeHTML(v.name)}</b> meets every requirement for ${escapeHTML(mission.name)}. ${v.owned ? 'Press A or ENTER to confirm this car.' : 'Unlock this car to use it.'}</p>`
            : `<ul>${elig.reasons.map((r) => `<li><b>${escapeHTML(r.title)}</b> — ${escapeHTML(r.detail)}</li>`).join('')}</ul>`}
        </div>` : ''}
        <div class="vpi-block" style="--tier:${v.tier.color}">
          <div class="vpi-number-wrap"><span class="eyebrow">VEHICLE PERFORMANCE INDEX</span><div class="vpi-number">${v.vpi}</div></div>
          <div class="vpi-side">${tierBadge(v.tier, 'large')}<span class="vpi-tier-name">TIER ${v.tier.id} // ${v.tier.label.toUpperCase()}</span><small>${next ? `${next.min - v.vpi} VPI to tier ${next.id}` : 'Top performance tier'}</small>${v.vpi !== v.baseVPI ? `<em class="vpi-delta">STOCK ${v.baseVPI} → ${v.vpi >= v.baseVPI ? '+' : ''}${v.vpi - v.baseVPI}</em>` : '<em class="vpi-stock">STOCK CONFIGURATION</em>'}</div>
        </div>
        <div class="panel-section-title"><span>PERFORMANCE PROFILE</span><span>0–100</span></div>
        <div class="stat-list">${profileRows}</div>
        <div class="panel-section-title"><span>VEHICLE EXPERIENCE</span><span>VXP DOES NOT CHANGE PERFORMANCE</span></div>
        <div class="vxp-block">
          <div class="vxp-top"><b>LEVEL ${v.xpInfo.level} — ${v.xpInfo.name.toUpperCase()}</b><span>${formatScore(v.xp)} VXP${v.xpInfo.nextThreshold ? ` / ${formatScore(v.xpInfo.nextThreshold)}` : ''}</span></div>
          <div class="xp-bar"><i style="width:${(v.xpInfo.progress * 100).toFixed(1)}%"></i></div>
          <small>${v.xpInfo.nextThreshold ? `${formatScore(v.xpInfo.toNext)} VXP to level ${v.xpInfo.level + 1} — ${v.xpInfo.nextName}.` : 'Maximum vehicle level reached.'} Level rewards unlock special paint finishes.</small>
        </div>
        ${!v.owned ? `
        <div class="garage-lock-card">
          <span class="eyebrow">NOT IN YOUR GARAGE</span>
          <p>Preview only. Unlock this vehicle to select it for events, paint it and install upgrades.</p>
          <button class="btn primary" data-focus data-focus-key="unlock:${v.id}" data-action="unlock-vehicle" data-id="${v.id}" data-help="Buy this vehicle with credits. Price is independent of its VPI.">UNLOCK FOR ${formatScore(v.unlockCost)} CR</button>
        </div>` : `
        <div class="panel-section-title"><span>PAINT FINISH</span><span>${escapeHTML(v.paint.name.toUpperCase())}</span></div>
        <div class="paint-grid">${paintButtons}</div>
        <div class="panel-section-title"><span>PERFORMANCE UPGRADES</span><span>${upgradeKeys.length} CATEGORIES</span></div>
        <div class="upgrade-grid">${upgradeButtons}</div>`}
        <div class="garage-extra-actions">
          <button class="btn secondary small" data-focus data-focus-key="garage:compare" data-action="toggle-compare" data-help="Compare this vehicle with another side by side.">COMPARE VEHICLES</button>
        </div>
      </div>`;
  }

  _renderGarage(preferredKey = null) {
    const save = this.save;
    const list = this._garageList();
    let v = this.getGarageDisplayView();
    if (!v) { this.game.showMain(); return; }
    if (list.length && !list.some((x) => x.id === v.id)) {
      const pick = this._pickGarageView(list);
      if (pick.owned) { save.selectedVehicle = pick.id; this.garagePreviewId = null; this.saveManagerSave(); }
      else this.garagePreviewId = pick.id;
      v = this.getGarageDisplayView();
    }
    const tabs = this._garageTabIds();
    const mission = this._garageMission();
    const stats = getGarageStats(save);
    const upgradesInstalled = Object.values(v.upgrades).reduce((a, b) => a + b, 0);
    const next = nextTier(v.vpi);
    const ret = this.garageReturn;
    let retText = '';
    if (mission) {
      retText = `CHOOSE YOUR CAR // ${mission.name}`;
    } else if (ret?.type === 'missions') {
      const m = this.game.missionManager.getMission(ret.missionId);
      retText = `RETURNING TO EVENT // ${m ? m.name : 'Mission browser'}`;
    } else if (ret?.type === 'timeattack') {
      retText = `RETURNING TO TIME ATTACK // ${TRACK_BY_ID[ret.trackId]?.name || 'Circuit select'}`;
    }
    this.screen = 'garage';
    this.hudActive = false;
    this.hideModals();
    this._unmountReact();
    this.screenRoot.innerHTML = `
      <section class="screen garage-screen active">
        <div class="screen-head compact">
          <div><span class="eyebrow">${retText ? escapeHTML(retText) : 'VEHICLE SHOWROOM'}</span><h2>${mission ? 'CHOOSE YOUR CAR' : 'GARAGE'}</h2></div>
          <div class="head-stats">
            <div><small>OWNED</small><b>${stats.owned} <span>/ ${stats.total}</span></b></div>
            <div><small>BEST VPI</small><b>${stats.bestVPI}</b></div>
            <div><small>GARAGE LEVELS</small><b>${stats.totalLevels}</b></div>
            <div><small>CREDITS</small><b>${formatScore(save.credits)}</b></div>
          </div>
        </div>
        <div class="category-tabs garage-tabs">
          ${mission ? '<span class="garage-tabs-tag">REQUIRED CLASS</span>' : ''}
          ${tabs.map((cid) => `<button class="tab-chip ${this.garageFilter === cid ? 'active' : ''}" data-focus data-focus-key="gfilter:${cid}" data-action="garage-filter" data-class="${cid}" data-help="${cid === 'all' ? 'Show all vehicle classes.' : `Show ${classLabel(cid)} class vehicles.`}">${cid === 'all' ? 'ALL' : classLabel(cid).toUpperCase()}</button>`).join('')}
          <button class="tab-chip back-chip" data-focus data-focus-key="garage:back" data-action="garage-back" data-help="${mission ? 'Go back to the event list without changing car.' : ret ? 'Return to the event briefing.' : 'Return to the main menu.'}">← ${ret ? 'BACK TO EVENT' : 'MAIN MENU'}</button>
        </div>
        ${mission ? this._garageReqMarkup(mission) : ''}
        <div class="garage-layout">
          <div class="garage-list scroll-area">
            ${list.map((x) => this._garageVehicleCard(x, v.id)).join('')}
          </div>
          <div class="garage-center">
            <div class="garage-vpi-float" style="--tier:${v.tier.color}">
              <span class="eyebrow">VPI</span>
              <b>${v.vpi}</b>
              <span class="gvf-tier">${tierBadge(v.tier)} <em>${v.tier.label.toUpperCase()}</em></span>
            </div>
            <div class="garage-carplate">
              <span class="eyebrow" style="color:${v.classInfo.accent}">${v.classInfo.name.toUpperCase()} CLASS  //  ${String(v.classInfo.index).padStart(2, '0')}  //  ${v.owned ? (save.selectedVehicle === v.id ? 'ACTIVE VEHICLE' : 'IN GARAGE') : 'PREVIEW ONLY'}</span>
              <b>${escapeHTML(v.name)}</b>
              <p>${escapeHTML(v.tagline || '')}</p>
              <div class="carplate-chips"><span>${v.stats.topSpeed} KM/H</span><span>${Math.round(v.stats.mass)} KG</span><span>${v.stats.power} KW</span><span>${upgradesInstalled} UPGRADE STAGES</span></div>
            </div>
            <div class="garage-orbit-hint"><kbd>Q</kbd><kbd>E</kbd> / TRIGGERS ROTATE CAMERA</div>
          </div>
          <aside class="garage-panel glass scroll-area">
            ${this._garagePanelMarkup(v)}
          </aside>
        </div>
      </section>`;
    this._renderChrome();
    this.focus.refresh(preferredKey || `vehicle:${v.id}`);
  }

  showGarage(returnCtx = null, opts = {}) {
    this.hudActive = false;
    this.garageReturn = returnCtx || null;
    this.garagePreviewId = null;
    const mission = this._garageMission();
    const tabs = this._garageTabIds();
    let filter = opts.filterClass && tabs.includes(opts.filterClass) ? opts.filterClass : null;
    if (!filter && mission) {
      // Event garage: open on the car class the event requires. With several allowed classes,
      // keep the active car's class when it is allowed, else use the first class with a ready car.
      const allowed = this._missionClassFilter(mission);
      const current = getVehicleView(this.save, this.save.selectedVehicle);
      if (allowed) {
        if (current && allowed.includes(current.classId)) filter = current.classId;
        else {
          const pick = this._pickGarageView(this._garageBaseList());
          filter = pick ? pick.classId : allowed[0];
        }
      }
    }
    this.garageFilter = filter || 'all';
    // Keep the active car when this list shows it; otherwise show the best owned car in the list.
    const list = this._garageList();
    const current = getVehicleView(this.save, this.save.selectedVehicle);
    if (!current || !list.some((v) => v.id === current.id)) {
      const pick = this._pickGarageView(list);
      if (pick) {
        if (pick.owned) { this.save.selectedVehicle = pick.id; this.saveManagerSave(); }
        else this.garagePreviewId = pick.id;
      }
    }
    this._renderGarage();
  }

  /** Requirement strip above the car list in the event garage: required class, VPI window and ready count. */
  _garageReqMarkup(mission) {
    const mm = this.game.missionManager;
    const req = mission.vehicleRestrictions || {};
    const pool = this._garageBaseList();
    const eligible = pool.filter((v) => mm.checkEligibility(mission, v).eligible).length;
    const owned = pool.filter((v) => v.owned).length;
    const wanted = req.vehicleId
      ? (VEHICLE_BY_ID[req.vehicleId]?.name || req.vehicleId)
      : req.classes?.length ? req.classes.map(classLabel).join(' / ') : 'Open class';
    const vpi = req.minimumVPI != null && req.maximumVPI != null ? `${req.minimumVPI}–${req.maximumVPI}`
      : req.minimumVPI != null ? `${req.minimumVPI}+`
        : req.maximumVPI != null ? `≤ ${req.maximumVPI}` : 'Any';
    return `
      <div class="garage-req ${eligible ? 'ok' : 'bad'}">
        <span class="gr-tag">EVENT REQUIREMENTS</span>
        <span class="gr-item"><small>CLASS</small><b>${escapeHTML(wanted)}</b></span>
        <span class="gr-item"><small>VPI</small><b>${escapeHTML(vpi)}</b></span>
        <span class="gr-count"><b>${eligible}</b> OF ${pool.length} ${eligible === 1 ? 'CAR' : 'CARS'} READY • ${owned} OWNED</span>
        <span class="gr-hint">${eligible ? 'PRESS A / ENTER ON A CAR TO CONFIRM IT' : 'NO ELIGIBLE CAR YET — UNLOCK OR UPGRADE ONE'}</span>
      </div>`;
  }

  // ---------------------------------------------------------------------------------------
  // Start overlay: big blue START with BACK below it, shown once a car is picked for an event
  // ---------------------------------------------------------------------------------------
  _startOverlayMarkup(mission, view, eligibility) {
    const track = TRACK_BY_ID[mission.track];
    const req = mission.vehicleRestrictions || {};
    const classText = req.vehicleId
      ? (VEHICLE_BY_ID[req.vehicleId]?.name || 'Specific vehicle')
      : req.classes?.length ? req.classes.map(classLabel).join(' / ') : 'Open class';
    const vpiText = req.minimumVPI != null && req.maximumVPI != null ? `VPI ${req.minimumVPI}–${req.maximumVPI}`
      : req.minimumVPI != null ? `VPI ${req.minimumVPI}+`
        : req.maximumVPI != null ? `VPI ≤ ${req.maximumVPI}` : 'Any VPI';
    const blocked = !eligibility.eligible;
    const locked = eligibility.reasons.some((r) => r.kind === 'unlock');
    const goLabel = blocked ? (locked ? 'EVENT LOCKED' : 'CAR NOT ELIGIBLE') : 'START';
    const goHelp = blocked
      ? `${view.name} cannot start ${mission.name}: ${eligibility.reasons.map((r) => r.title).join(', ')}. Press B or BACK to choose another car.`
      : `Start ${mission.name} now with the ${view.name}.`;
    const fmt = mission.category === 'music_rally' ? 'MUSIC RALLY' : `${mission.laps} LAP${mission.laps === 1 ? '' : 'S'}`;
    const touch = this._isTouchUI();
    const hint = touch
      ? (blocked ? 'TAP BACK TO CHOOSE ANOTHER CAR' : 'TAP START TO RACE')
      : (blocked
        ? '<kbd>B</kbd> BACK TO GARAGE <span class="sep"></span> <kbd>A</kbd> WHY BLOCKED'
        : '<kbd>A</kbd> START <span class="sep"></span> <kbd>B</kbd> BACK <span class="sep"></span> <kbd>▲</kbd><kbd>▼</kbd> CHOOSE');
    return `
      <div class="modal-layer start-layer open" role="dialog" aria-modal="true" aria-label="Start event">
        <div class="modal-backdrop" data-action="start-back"></div>
        <div class="start-head">
        <div class="start-top">
          <span class="eyebrow">READY TO RACE  //  ${escapeHTML(categoryLabel(mission.category).toUpperCase())}</span>
          <h2 class="start-event">${escapeHTML(mission.name)}</h2>
          <div class="start-meta"><span>${escapeHTML(track.name)}</span><i></i><span>${fmt}</span><i></i><span>${escapeHTML(classText)}</span><i></i><span>${escapeHTML(vpiText)}</span></div>
        </div>
        <div class="start-car ${blocked ? 'bad' : 'ok'}">
          <div class="start-car-info">
            <span class="start-car-tag">YOUR MACHINE</span>
            <b>${escapeHTML(view.name)}</b>
            <small>${view.classInfo.name.toUpperCase()} CLASS • VPI ${view.vpi} • TIER ${view.tier.id}</small>
          </div>
          <span class="start-elig ${blocked ? 'bad' : 'ok'}"><i></i>${blocked ? 'CAR NOT ELIGIBLE' : 'CAR ELIGIBLE'}</span>
        </div>
        ${blocked ? `<ul class="start-reasons">${eligibility.reasons.map((r) => `<li><b>${escapeHTML(r.title)}</b> — ${escapeHTML(r.detail)}</li>`).join('')}</ul>` : ''}
        </div>
        <div class="start-actions">
          <button type="button" class="start-go ${blocked ? 'blocked' : ''}" data-focus data-focus-key="start:go" data-action="start-go" data-help="${escapeHTML(goHelp)}">
            <span class="start-go-label">${goLabel}</span>
          </button>
          <button type="button" class="start-back-btn" data-focus data-focus-key="start:back" data-action="start-back" data-help="Go back to the garage and pick another car.">BACK</button>
        </div>
        <div class="start-hint">${hint}</div>
      </div>`;
  }

  _openStartOverlay(vehicleId) {
    const mission = this._garageMission();
    const view = getVehicleView(this.save, vehicleId || this.save.selectedVehicle);
    if (!mission || !view) return;
    const eligibility = this.game.missionManager.checkEligibility(mission, view);
    this.modalRoot.innerHTML = this._startOverlayMarkup(mission, view, eligibility);
    this.startOverlayOpen = true;
    this._refreshChromeVisibility();
    this.root.classList.add('no-chrome', 'start-open');
    this.game.audio.sfx(eligibility.eligible ? 'confirm' : 'message');
    this.focus.refresh('start:go');
  }

  /** BACK on the start overlay returns to the garage with the picked car still highlighted. */
  _closeStartOverlay() {
    if (!this.startOverlayOpen) return;
    this.startOverlayOpen = false;
    this.modalRoot.innerHTML = '';
    this.root.classList.remove('start-open');
    this._refreshChromeVisibility();
    this.game.audio.sfx('back');
    const v = this.getGarageDisplayView();
    if (v) this.focus.refresh(`vehicle:${v.id}`);
  }

  // ---------------------------------------------------------------------------------------
  // Vehicle comparison
  // ---------------------------------------------------------------------------------------
  openCompare() {
    const v = this.getGarageDisplayView();
    if (!v) return;
    const others = getAllVehicleViews(this.save).filter((x) => x.id !== v.id);
    if (!this.compareId || this.compareId === v.id) this.compareId = (others.find((x) => x.owned) || others[0])?.id || null;
    this.compareOpen = true;
    this.modalRoot.innerHTML = this._compareMarkup();
    this._refreshChromeVisibility();
    this.focus.refresh('compare:prev');
    this.game.audio.sfx('confirm');
  }

  _cycleCompare(dir) {
    const v = this.getGarageDisplayView();
    const others = getAllVehicleViews(this.save).filter((x) => x.id !== v?.id);
    if (!others.length) return;
    const idx = Math.max(0, others.findIndex((x) => x.id === this.compareId));
    this.compareId = others[(idx + dir + others.length) % others.length].id;
    this.modalRoot.innerHTML = this._compareMarkup();
    this.focus.refresh(dir > 0 ? 'compare:next' : 'compare:prev');
    this.game.audio.sfx('tab');
  }

  closeCompare() {
    this.compareOpen = false;
    this.modalRoot.innerHTML = '';
    this._refreshChromeVisibility();
    this.focus.refresh('garage:compare');
    this.game.audio.sfx('back');
  }

  _compareColumn(v, side) {
    const next = nextTier(v.vpi);
    const bars = PROFILE_KEYS.map((key) => `<div class="cmp-bar-row"><span>${PROFILE_LABELS[key]}</span><div class="cmp-track"><i style="width:${clamp(v.profile[key], 0, 100).toFixed(1)}%;background:${v.tier.color}"></i></div><b>${v.profile[key].toFixed(0)}</b></div>`).join('');
    const upgrades = Object.entries(v.upgrades).filter(([, lvl]) => lvl > 0).map(([cat, lvl]) => `${CONFIG.upgrades[cat].name} L${lvl}`).join(' • ') || 'Stock';
    return `
      <div class="cmp-col" style="--tier:${v.tier.color}">
        <div class="cmp-top"><span class="eyebrow">${side === 'left' ? 'CURRENTLY VIEWING' : 'COMPARISON VEHICLE'}</span>${side === 'right' ? `<div class="cmp-cycler"><button class="icon-btn" data-focus data-focus-key="compare:prev" data-action="cycle-compare" data-dir="-1" data-help="Previous comparison vehicle.">‹</button><button class="icon-btn" data-focus data-focus-key="compare:next" data-action="cycle-compare" data-dir="1" data-help="Next comparison vehicle.">›</button></div>` : ''}</div>
        <h3>${escapeHTML(v.name)}</h3>
        <div class="cmp-sub"><span>${v.classInfo.name.toUpperCase()} CLASS</span>${tierBadge(v.tier)}<span>VPI <b>${v.vpi}</b></span><span>LV ${v.xpInfo.level}</span></div>
        <div class="cmp-bars">${bars}</div>
        <div class="cmp-specs">
          <div><small>TOP SPEED</small><b>${Math.round(v.stats.topSpeed)} <em>km/h</em></b></div>
          <div><small>0–100 EST.</small><b>${(100 / 3.6 / Math.max(1, v.stats.accel * 0.82)).toFixed(1)} <em>s</em></b></div>
          <div><small>WEIGHT</small><b>${Math.round(v.stats.mass)} <em>kg</em></b></div>
          <div><small>POWER</small><b>${Math.round(v.stats.power)} <em>kW</em></b></div>
          <div><small>POWER / WEIGHT</small><b>${(v.stats.power / (v.stats.mass / 1000)).toFixed(0)} <em>kW/t</em></b></div>
          <div><small>DRIFT GRIP</small><b>${v.stats.driftGrip.toFixed(2)}</b></div>
        </div>
        <div class="cmp-upgrades"><small>UPGRADE CONFIGURATION</small><span>${escapeHTML(upgrades)}</span></div>
        <div class="cmp-next">${next ? `${next.min - v.vpi} VPI to tier ${next.id}` : 'Top performance tier'}</div>
      </div>`;
  }

  _compareMarkup() {
    const a = this.getGarageDisplayView();
    const b = getAllVehicleViews(this.save).find((x) => x.id === this.compareId) || getAllVehicleViews(this.save).find((x) => x.id !== a?.id);
    if (!a || !b) return '';
    const diff = b.vpi - a.vpi;
    return `
      <div class="modal-layer compare-layer open">
        <div class="modal-backdrop" data-action="close-compare"></div>
        <div class="modal compare-modal glass">
          <div class="modal-head">
            <div><span class="eyebrow">GARAGE // SIDE BY SIDE</span><h2>VEHICLE COMPARISON</h2></div>
            <button class="btn secondary small modal-close" data-focus data-focus-key="compare:close" data-action="close-compare" data-help="Close the comparison and return to the garage.">CLOSE ✕</button>
          </div>
          <div class="cmp-vs"><span>VPI DIFFERENCE</span><b style="color:${diff >= 0 ? b.tier.color : a.tier.color}">${diff === 0 ? 'LEVEL' : `${diff > 0 ? '+' : ''}${diff} ${diff > 0 ? 'TO RIGHT' : 'TO LEFT'}`}</b><span>Vehicle class and VPI are separate systems. Two cars with similar VPI can drive very differently.</span></div>
          <div class="cmp-grid">
            ${this._compareColumn(a, 'left')}
            ${this._compareColumn(b, 'right')}
          </div>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------------------------------
  // Time Attack
  // ---------------------------------------------------------------------------------------
  prepareTimeAttackContext(trackId = null) {
    if (trackId && TRACK_BY_ID[trackId]) this.selectedTrackId = trackId;
    if (!TRACK_BY_ID[this.selectedTrackId]) this.selectedTrackId = TRACKS[0].id;
  }

  _timeAttackMarkup() {
    const save = this.save;
    const track = TRACK_BY_ID[this.selectedTrackId] || TRACKS[0];
    const view = getVehicleView(save, save.selectedVehicle) || getAllVehicleViews(save)[0];
    const mm = this.game.missionManager;
    const medals = mm.getTimeAttackMedals(track, view.classId);
    const record = mm.getTimeAttackRecord(track.id, view.classId);
    const board = mm.getLeaderboard(track.id, view.classId);
    const nextClass = VEHICLE_CLASSES[(VEHICLE_CLASSES.findIndex((c) => c.id === view.classId) + 1) % VEHICLE_CLASSES.length];
    return `
      <section class="screen timeattack-screen active">
        <div class="screen-head compact">
          <div><span class="eyebrow">TIME ATTACK // CLASS RECORDS</span><h2>TIME ATTACK</h2></div>
          <div class="head-stats">
            <div><small>CLASS</small><b>${view.classInfo.name.toUpperCase()}</b></div>
            <div><small>VEHICLE</small><b>${escapeHTML(view.name)}</b></div>
            <div><small>VPI</small><b style="color:${view.tier.color}">${view.vpi} <span>${view.tier.id}</span></b></div>
          </div>
        </div>
        <div class="ta-layout">
          <div class="track-list scroll-area">
            ${SELECTABLE_TRACKS.map((t) => {
              const rec = mm.getTimeAttackRecord(t.id, view.classId);
              const m = mm.getTimeAttackMedals(t, view.classId);
              return `<button class="track-card ${t.id === track.id ? 'selected' : ''}" style="--accent:${t.accent}" data-focus data-focus-key="track:${t.id}" data-action="select-track" data-id="${t.id}" data-help="${escapeHTML(t.name)} — ${escapeHTML(t.description)}">
                <span class="tc-map">${miniSvg(t.id)}</span>
                <span class="tc-body">
                  <span class="tc-sub">${escapeHTML(t.subtitle)}</span>
                  <strong>${escapeHTML(t.name)}</strong>
                  <span class="tc-meta"><i>${Math.round(getMiniPath(t.id).length)} m</i><i>${t.laps} LAPS</i><i>${t.width} m WIDE</i></span>
                  <span class="tc-record">${rec ? `${medalDot(rec.medal)} PB ${formatTime(rec.timeMs)} <em>${escapeHTML(rec.vehicleName.toUpperCase())}</em>` : `NO ${view.classInfo.name.toUpperCase()} RECORD • GOLD ${formatTime(m.gold)}`}</span>
                </span>
              </button>`;
            }).join('')}
          </div>
          <div class="preview-window">
            <div class="preview-tag"><span class="live-dot"></span>LIVE 3D TRACK PREVIEW</div>
            <div class="track-hud glass" style="--accent:${track.accent}">
              ${miniSvg(track.id)}
              <div><span class="eyebrow">${escapeHTML(track.subtitle)}</span><b>${escapeHTML(track.name)}</b><small>${Math.round(getMiniPath(track.id).length)} m • ${track.laps} laps • ${track.atmosphere}</small></div>
            </div>
          </div>
          <aside class="briefing glass scroll-area">
            <div class="briefing-head">
              <div><span class="eyebrow">CIRCUIT BRIEFING</span><h3>${escapeHTML(track.name)}</h3></div>
              <div class="brief-tags"><span class="ta-lap-chip">${track.laps} LAPS</span></div>
            </div>
            <p class="brief-desc">${escapeHTML(track.description)}</p>
            <div class="brief-facts">
              <div><small>LENGTH</small><b>${Math.round(getMiniPath(track.id).length)} m</b></div>
              <div><small>WIDTH</small><b>${track.width} m</b></div>
              <div><small>CHECKPOINTS</small><b>${track.checkpoints.length}</b></div>
              <div><small>THEME</small><b>${escapeHTML(track.atmosphere.split('/')[0].trim())}</b></div>
            </div>
            <div class="req-list">
              <div class="req-row"><span>VEHICLE</span><b>${escapeHTML(view.name)} (${view.owned ? 'ready' : 'locked'})</b></div>
              <div class="req-row"><span>CLASS RECORD KEY</span><b>${view.classInfo.name.toUpperCase()} // ${escapeHTML(track.id.toUpperCase())}</b></div>
              <div class="req-row"><span>GHOST</span><b>${record?.ghost ? 'Class personal best available' : 'No ghost yet — set a benchmark'}</b></div>
              <div class="req-row"><span>NEXT CLASS TARGET</span><b>${nextClass.name} scales to ${formatTime(mm.getTimeAttackMedals(track, nextClass.id).gold)} gold</b></div>
            </div>
            <div class="medal-panel">
              <div class="medal-panel-title"><span>MEDAL TARGETS // ${view.classInfo.name.toUpperCase()}</span><span>TIME</span></div>
              <div class="medal-row"><span>${medalDot('bronze')}<b>BRONZE</b></span><span>${formatTime(medals.bronze)}</span><em>${formatScore(CONFIG.rewards.timeAttackCumulative[1])} CR*</em></div>
              <div class="medal-row"><span>${medalDot('silver')}<b>SILVER</b></span><span>${formatTime(medals.silver)}</span><em>${formatScore(CONFIG.rewards.timeAttackCumulative[2])} CR*</em></div>
              <div class="medal-row"><span>${medalDot('gold')}<b>GOLD</b></span><span>${formatTime(medals.gold)}</span><em>${formatScore(CONFIG.rewards.timeAttackCumulative[3])} CR*</em></div>
              <div class="reward-line"><span>TIME ATTACK MEDALS</span><span>Targets scale by class from data. *Cumulative reward once per class and circuit.</span></div>
            </div>
            <div class="record-box">
              <div class="record-head"><span class="eyebrow">CLASS PERSONAL BEST</span>${record ? `${medalDot(record.medal)} <b>${medalWord(record.medal)}</b>` : `<b>NO RECORD</b>`}</div>
              ${record ? `<div class="record-time">${formatTime(record.timeMs)}</div><div class="record-meta">${escapeHTML(record.vehicleName)} • VPI ${record.vpi} • Best lap ${formatTimeShort(record.bestLapMs)} • ${formatDate(record.date)}</div>` : `<p class="record-empty">Your best lap for ${view.classInfo.name} class will appear here. A ghost is saved with every new personal best.</p>`}
              ${board.length ? `<div class="mini-board">${board.slice(0, 3).map((r, i) => `<div><span>${i + 1}</span><b>${formatTime(r.timeMs)}</b><em>${escapeHTML(r.vehicleName)}</em><small>VPI ${r.vpi}</small></div>`).join('')}</div>` : ''}
            </div>
            <div class="brief-actions">
              <button class="btn primary" data-focus data-focus-key="ta:start" data-action="launch-ta" data-help="Start a Time Attack run on this circuit with the selected vehicle."><span>START TIME ATTACK</span><span class="btn-arrow">→</span></button>
              <button class="btn secondary" data-focus data-focus-key="ta:garage" data-action="garage-from-ta" data-help="Open the garage to choose another vehicle for Time Attack."><span>CHANGE VEHICLE</span></button>
            </div>
          </aside>
        </div>
      </section>`;
  }

  showTimeAttack(preferredKey = null) {
    this.hudActive = false;
    this.screen = 'timeattack';
    this.hideModals();
    this.prepareTimeAttackContext();
    this._unmountReact();
    this.screenRoot.innerHTML = this._timeAttackMarkup();
    this._renderChrome();
    this.game.syncTrackPreview();
    this.focus.refresh(preferredKey || `track:${this.selectedTrackId}`);
  }

  // ---------------------------------------------------------------------------------------
  // Records
  // ---------------------------------------------------------------------------------------
  _recordsBody() {
    const save = this.save;
    const mm = this.game.missionManager;
    if (this.recordsTab === 'bests') {
      const recs = Object.values(save.records).filter((r) => r.kind === 'time_attack').sort((a, b) => SELECTABLE_TRACKS.findIndex((t) => t.id === a.trackId) - SELECTABLE_TRACKS.findIndex((t) => t.id === b.trackId) || a.classId.localeCompare(b.classId));
      if (!recs.length) return `<div class="empty-state"><span class="empty-mark">TA</span><h3>NO LAPS ON THE BOARD</h3><p>Set a clean Time Attack run and your best time, vehicle snapshot and ghost will be saved here.</p><button class="btn primary small" data-focus data-focus-key="empty:ta" data-action="records-empty-cta" data-target="timeattack">OPEN TIME ATTACK →</button></div>`;
      return `<table class="data-table"><thead><tr><th>Circuit</th><th>Class</th><th>Best time</th><th>Best lap</th><th>Medal</th><th>Vehicle</th><th>VPI</th><th>Date</th></tr></thead><tbody>${recs.map((r) => `<tr><td><b>${escapeHTML(r.trackName || TRACK_BY_ID[r.trackId]?.name || r.trackId)}</b></td><td>${escapeHTML(classLabel(r.classId).toUpperCase())}</td><td class="mono strong">${formatTime(r.timeMs)}</td><td class="mono">${formatTimeShort(r.bestLapMs)}</td><td>${medalDot(r.medal)} ${medalWord(r.medal)}</td><td>${escapeHTML(r.vehicleName)}</td><td><span class="tier-inline" style="--tier:${CONFIG.tiers.find((t) => t.id === r.tierId)?.color || '#fff'}">${r.tierId} · ${r.vpi}</span></td><td>${formatDate(r.date)}</td></tr>`).join('')}</tbody></table>`;
    }
    if (this.recordsTab === 'missions') {
      return `<table class="data-table"><thead><tr><th>Event</th><th>Category</th><th>Status</th><th>Best</th><th>Completions</th><th>Attempts</th></tr></thead><tbody>${MISSIONS.map((m) => {
        const v = mm.getMissionView(m);
        const p = v.progress;
        return `<tr class="${!v.unlocked ? 'row-locked' : ''}"><td><b>${escapeHTML(m.name)}</b><small>${escapeHTML(TRACK_BY_ID[m.track]?.name || '')}</small></td><td>${categoryBadge(m.category)} ${categoryLabel(m.category)}</td><td>${v.unlocked ? (p.rewardRank ? `${medalDot(p.bestMedal)} ${medalWord(p.bestMedal)}` : (p.completions ? 'COMPLETED' : 'OPEN')) : 'LOCKED'}</td><td class="mono">${p.best !== null && p.best !== undefined ? formatThreshold(p.best, m.scoreType) : '—'}</td><td>${p.completions || 0}</td><td>${p.attempts || 0}</td></tr>`;
      }).join('')}</tbody></table>`;
    }
    if (this.recordsTab === 'vehicles') {
      const views = getAllVehicleViews(save).filter((v) => v.owned);
      return `<table class="data-table"><thead><tr><th>Vehicle</th><th>Class</th><th>VPI</th><th>Tier</th><th>VXP level</th><th>VXP</th><th>Upgrade stages</th><th>Paint</th></tr></thead><tbody>${views.map((v) => `<tr><td><b>${escapeHTML(v.name)}</b>${save.selectedVehicle === v.id ? ' <span class="you-chip">ACTIVE</span>' : ''}</td><td>${v.classInfo.name}</td><td class="mono strong" style="color:${v.tier.color}">${v.vpi}</td><td>${tierBadge(v.tier)} ${v.tier.label}</td><td>LV ${v.xpInfo.level} — ${v.xpInfo.name}</td><td class="mono">${formatScore(v.xp)}</td><td>${Object.values(v.upgrades).reduce((a, b) => a + b, 0)} / ${Object.keys(v.upgrades).length * 3}</td><td>${escapeHTML(v.paint.name)}</td></tr>`).join('')}</tbody></table>`;
    }
    if (this.recordsTab === 'leaderboards') {
      const track = TRACK_BY_ID[this.lbTrackId] || TRACKS[0];
      const board = mm.getLeaderboard(track.id, this.lbClassId);
      return `
        <div class="lb-controls">
          <div class="lb-picker"><small>Circuit</small><button class="icon-btn" data-focus data-focus-key="lb:track:-1" data-action="lb-cycle" data-field="track" data-dir="-1" data-help="Previous circuit leaderboard.">‹</button><b>${escapeHTML(track.name)}</b><button class="icon-btn" data-focus data-focus-key="lb:track:1" data-action="lb-cycle" data-field="track" data-dir="1" data-help="Next circuit leaderboard.">›</button></div>
          <div class="lb-picker"><small>Vehicle class</small><button class="icon-btn" data-focus data-focus-key="lb:class:-1" data-action="lb-cycle" data-field="class" data-dir="-1" data-help="Previous class leaderboard.">‹</button><b>${classLabel(this.lbClassId).toUpperCase()}</b><button class="icon-btn" data-focus data-focus-key="lb:class:1" data-action="lb-cycle" data-field="class" data-dir="1" data-help="Next class leaderboard.">›</button></div>
          <div class="lb-note">LOCAL ARCHIVE // Records are separated by circuit and class. Each run stores a vehicle snapshot.</div>
        </div>
        ${board.length ? `<table class="data-table"><thead><tr><th>Pos</th><th>Time</th><th>Best lap</th><th>Vehicle</th><th>VPI / tier</th><th>Configuration snapshot</th><th>Date</th></tr></thead><tbody>${board.map((r, i) => {
          const snap = r.snapshot || {};
          const ups = Object.entries(snap.upgrades || {}).filter(([, l]) => l > 0).map(([c, l]) => `${CONFIG.upgrades[c]?.name || c} L${l}`).join(', ') || 'Stock';
          return `<tr><td class="pos-cell">${i + 1}</td><td class="mono strong">${formatTime(r.timeMs)}</td><td class="mono">${formatTimeShort(r.bestLapMs)}</td><td><b>${escapeHTML(r.vehicleName)}</b></td><td><span class="tier-inline" style="--tier:${CONFIG.tiers.find((t) => t.id === r.tierId)?.color || '#fff'}">${r.tierId} · ${r.vpi}</span></td><td>${escapeHTML(ups)}</td><td>${formatDate(r.date)}</td></tr>`;
        }).join('')}</tbody></table>` : `<div class="empty-state"><span class="empty-mark">LB</span><h3>NO RUNS IN THIS CATEGORY</h3><p>Complete a Time Attack run with a ${classLabel(this.lbClassId)} class vehicle on ${escapeHTML(track.name)}. The top five runs are kept locally with their configuration snapshot.</p><button class="btn primary small" data-focus data-focus-key="empty:lb" data-action="records-empty-cta" data-target="timeattack">OPEN TIME ATTACK →</button></div>`}`;
    }
    // Career
    const s = save.stats;
    const owned = VEHICLES.filter((v) => save.vehicles[v.id]?.owned).length;
    const cards = [
      ['Missions completed', `${s.missionsCompleted || 0} / ${MISSIONS.length}`, 'Events finished at least once'],
      ['Gold medals', s.gold || 0, 'Earn a new gold tier once per event'],
      ['Silver medals', s.silver || 0, 'Awarded when a new tier is reached'],
      ['Bronze medals', s.bronze || 0, 'First step on the podium'],
      ['Personal records', s.personalRecords || 0, 'New class, track or event bests'],
      ['Races started', s.races || 0, 'Time Attack, missions and Music Rally'],
      ['Perfect runs', s.perfectRuns || 0, 'Clean finishes with zero contact'],
      ['Distance driven', `${(s.distanceKm || 0).toFixed(1)} km`, 'All completed runs'],
      ['Total VXP earned', formatScore(s.totalVxp || 0), 'Spread across every vehicle'],
      ['Total credits earned', formatScore(s.totalCredits || 0), 'Before upgrades and purchases'],
      ['Vehicles owned', `${owned} / ${VEHICLES.length}`, 'Unlocked with credits'],
      ['Missions attempted', s.missionsAttempted || 0, 'Includes retries and aborted runs']
    ];
    return `<div class="stat-grid">${cards.map(([label, value, sub]) => `<div class="stat-card glass"><small>${label}</small><b>${value}</b><span>${sub}</span></div>`).join('')}</div>`;
  }

  showRecords(preferredKey = null, preserve = false) {
    this.hudActive = false;
    this.screen = 'records';
    this.hideModals();
    const key = preferredKey || (preserve ? this.focus.captureKey() : null);
    this._unmountReact();
    this.screenRoot.innerHTML = `
      <section class="screen records-screen active">
        <div class="screen-head compact">
          <div><span class="eyebrow">CAREER ARCHIVE // LOCAL SAVE DATA</span><h2>RECORDS</h2></div>
          <div class="head-stats"><div><small>LICENCE</small><b>LV ${getXPInfo(this.save.stats.totalVxp || 0).level} <span>${getXPInfo(this.save.stats.totalVxp || 0).name.toUpperCase()}</span></b></div><div><small>GOLD MEDALS</small><b>${this.save.stats.gold || 0}</b></div><div><small>CREDITS</small><b>${formatScore(this.save.credits)}</b></div></div>
        </div>
        <div class="category-tabs">
          ${RECORD_TABS.map((t) => `<button class="tab-chip ${this.recordsTab === t.id ? 'active' : ''}" data-focus data-focus-key="rtab:${t.id}" data-action="records-tab" data-tab="${t.id}" data-help="Show ${t.label.toLowerCase()} records.">${t.label}</button>`).join('')}
          <button class="tab-chip back-chip" data-focus data-focus-key="records:back" data-action="go-main" data-help="Return to the main menu.">← MAIN MENU</button>
        </div>
        <div class="page-panel glass scroll-area records-panel">
          ${this._recordsBody()}
        </div>
      </section>`;
    this._renderChrome();
    this.focus.refresh(key || `rtab:${this.recordsTab}`);
  }

  _cycleLeaderboard(field, dir) {
    if (field === 'track') {
      const idx = SELECTABLE_TRACKS.findIndex((t) => t.id === this.lbTrackId);
      this.lbTrackId = SELECTABLE_TRACKS[(idx + dir + SELECTABLE_TRACKS.length) % SELECTABLE_TRACKS.length].id;
    } else {
      const idx = VEHICLE_CLASSES.findIndex((c) => c.id === this.lbClassId);
      this.lbClassId = VEHICLE_CLASSES[(idx + dir + VEHICLE_CLASSES.length) % VEHICLE_CLASSES.length].id;
    }
    this.game.audio.sfx('tab');
    this.showRecords(`lb:${field}:${dir}`, true);
  }

  // ---------------------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------------------
  _settingsRows(tab) {
    const s = this.save.settings;
    const range = (path, label, help, min, max, step) => ({ kind: 'range', path, label, help, min, max, step });
    const sel = (path, label, help, options, labels = {}) => ({ kind: 'select', path, label, help, options, labels });
    const tog = (path, label, help) => ({ kind: 'toggle', path, label, help });
    if (tab === 'graphics') {
      return [
        sel('graphics.resolution', 'Render Resolution', 'Auto follows the display up to a safe internal resolution. Fixed modes cap render height.', ['auto', '720p', '1080p', '1440p'], { auto: 'AUTO' }),
        tog('graphics.dynamicResolution', 'Dynamic Resolution', 'With Render Resolution on AUTO, lower the 3D render scale in heavy scenes to hold a smoother frame rate, then raise it again when there is headroom.'),
        { kind: 'fullscreen', path: 'graphics.windowMode', label: 'Window Mode', help: 'Switch between windowed and fullscreen. Uses your browser fullscreen API.' },
        { kind: 'status', label: 'VSync', value: 'DISPLAY MANAGED', help: 'The browser compositor controls display sync. Use Frame-rate Limit to reduce render load.' },
        sel('graphics.fpsLimit', 'Frame-rate Limit', 'Caps updates and rendering. Unlimited renders every display refresh.', ['0', '30', '60', '120', '144'], { '0': 'UNLIMITED' }),
        sel('graphics.shadows', 'Shadow Quality', 'Dynamic vehicle shadows. Off removes shadow maps for the best performance.', ['high', 'medium', 'low', 'off'], { high: 'HIGH', medium: 'MEDIUM', low: 'LOW', off: 'OFF' }),
        sel('graphics.reflections', 'Reflection Quality', 'Strength of environment reflections on paint, glass and wet roads.', ['high', 'medium', 'low'], { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' }),
        sel('graphics.textures', 'Texture Quality', 'Anisotropic filtering for road, window and billboard textures.', ['high', 'medium', 'low'], { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' }),
        sel('graphics.effects', 'Effects Quality', 'High enables full bloom glow, medium uses a lighter bloom, low disables bloom.', ['high', 'medium', 'low'], { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' }),
        tog('graphics.antialiasing', 'Anti-aliasing', 'Multisampled render target for smoother edges. Rebuilds the post chain when changed.')
      ];
    }
    if (tab === 'audio') {
      return [
        range('audio.master', 'Master Volume', 'Overall loudness of the game.', 0, 1, 0.05),
        range('audio.music', 'Music Volume', 'Menu and race music, plus Music Rally soundtracks.', 0, 1, 0.05),
        range('audio.engine', 'Engine Volume', 'Engine, throttle and gear layers.', 0, 1, 0.05),
        range('audio.environment', 'Environment Volume', 'Wind, tyre scrub, road hum and ambience.', 0, 1, 0.05),
        range('audio.ui', 'UI Volume', 'Menu feedback, countdown beeps and medal sounds.', 0, 1, 0.05)
      ];
    }
    if (tab === 'gameplay') {
      return [
        range('gameplay.steeringSensitivity', 'Steering Sensitivity', 'Scales steering lock and turn response. Lower is calmer at high speed.', 0.5, 1.5, 0.05),
        range('gameplay.cameraSensitivity', 'Camera Response', 'How quickly the chase camera follows your car.', 0.5, 1.5, 0.05),
        range('gameplay.cameraDistance', 'Camera Distance', 'How far the chase camera sits behind the car.', 4, 10, 0.2),
        range('gameplay.cameraShake', 'Camera Shake', 'Strength of speed buzz, kerb rumble and collision kicks. Zero turns shake off.', 0, 1, 0.05),
        range('gameplay.fov', 'Field of View', 'Base camera angle. The view opens further as speed rises.', 50, 85, 1),
        tog('gameplay.impactFlash', 'Impact Flash', 'Edge flashes on contact, GO, checkpoints and best laps. Turn off to use text, camera shake and sound only.'),
        tog('gameplay.vibration', 'Controller Vibration', 'Rumble on checkpoints, contact and finish for supported controllers.')
      ];
    }
    // Controls
    const kb = s.controls.keyboard;
    const touch = this._isTouchUI();
    const rows = [];
    if (touch) rows.push({ kind: 'touchsteer', path: 'touchSteer', label: 'Touch Steering', help: 'On-screen steering used in races: a centred slider, left and right buttons, or a turning wheel.', options: TOUCH_STEER_MODES });
    rows.push(
      range('controls.deadzone', 'Stick Deadzone', 'Ignore small left-stick movements around centre.', 0, 0.4, 0.02),
      range('controls.steerCurve', 'Stick Steering Curve', 'Higher values give finer control near centre and more lock at full deflection.', 1, 2, 0.05),
      { kind: 'status', label: 'Controller Layout', value: 'STANDARD GAMEPAD', help: 'RT throttle • LT brake • Left stick steer • A handbrake • Y reset • Start pause • D-pad / left stick navigation • A confirm • B back • LB / RB tabs.' }
    );
    if (touch) {
      // A touch screen has no keyboard to press, so remapping stays on devices with a keyboard.
      rows.push({ kind: 'status', label: 'Keyboard Bindings', value: 'KEYBOARD ONLY', help: 'Keyboard keys are changed on a device with a keyboard. Touch devices use the on-screen controls.' });
    } else {
      KEYBOARD_ACTIONS.forEach((a) => rows.push({ kind: 'key', action: a.id, label: a.label, help: `Change the keyboard key for ${a.label.toLowerCase()}. Press a new key, or Escape to cancel.` }));
    }
    rows.push({ kind: 'action', action: 'reset', label: 'Restore Default Settings', help: 'Reset graphics, audio, gameplay and controls to their original values. Save data is not affected.' });
    return rows;
  }

  _formatSettingValue(row) {
    const s = this.save.settings;
    if (row.kind === 'toggle') {
      const val = row.path.split('.').reduce((o, k) => o[k], s);
      return val ? 'ON' : 'OFF';
    }
    if (row.kind === 'range') {
      const val = Number(row.path.split('.').reduce((o, k) => o[k], s));
      const pct = /audio\./.test(row.path);
      if (pct) return `${Math.round(val * 100)}%`;
      if (row.path.endsWith('deadzone')) return val.toFixed(2);
      if (row.path.endsWith('fov')) return `${Math.round(val)}°`;
      if (row.path.endsWith('cameraDistance')) return `${val.toFixed(1)} m`;
      return Number.isInteger(row.step) ? String(Math.round(val)) : val.toFixed(2);
    }
    if (row.kind === 'select') {
      const val = String(row.path.split('.').reduce((o, k) => o[k], s));
      return row.labels?.[val] || val.toUpperCase();
    }
    if (row.kind === 'touchsteer') return String(this.touchSteerMode || 'slider').toUpperCase();
    if (row.kind === 'fullscreen') return document.fullscreenElement ? 'FULLSCREEN' : 'WINDOWED';
    return row.value || '';
  }

  _isTouchUI() { return document.documentElement.classList.contains('touch-ui'); }

  /** Live slider drag: write the value, apply it and update the readout without re-rendering. */
  _onSettingInput(e) {
    const el = e.target;
    if (!el?.matches?.('input.setting-range')) return;
    const path = el.dataset.path;
    if (!path) return;
    const seg = path.split('.');
    let obj = this.save.settings;
    for (let i = 0; i < seg.length - 1; i++) obj = obj[seg[i]];
    obj[seg[seg.length - 1]] = parseFloat(el.value);
    this.game.applySettings();
    const out = el.closest('.setting-row')?.querySelector('.s-value');
    if (out) out.textContent = this._formatSettingValue({ kind: 'range', path });
    const now = performance.now();
    if (now - (this._lastRangeTick || 0) > 90) { this._lastRangeTick = now; this.game.audio.sfx('tick'); }
  }

  _settingRow(row) {
    const touch = this._isTouchUI();
    const help = escapeHTML(row.help || '');
    if (row.kind === 'status') {
      return `<div class="setting-row status-row"><div class="s-info"><span class="s-label">${escapeHTML(row.label)}</span><small>${escapeHTML(row.help || '')}</small></div><span class="s-value status-val">${escapeHTML(row.value || '')}</span><span class="s-hint"></span></div>`;
    }
    if (row.kind === 'key') {
      if (touch) return '';
      const key = this.save.settings.controls.keyboard[row.action] || '—';
      return `<button class="setting-row key-row" data-focus data-focus-key="key:${row.action}" data-action="remap-key" data-key-action="${row.action}" data-help="${escapeHTML(row.help || '')}"><div class="s-info"><span class="s-label">${escapeHTML(row.label)}</span><small>Keyboard binding</small></div><span class="s-value"><kbd class="keycap">${escapeHTML(prettyKey(key))}</kbd></span><span class="s-hint">CHANGE</span></button>`;
    }
    if (row.kind === 'action') {
      return `<button class="setting-row key-row" data-focus data-focus-key="setting:reset" data-action="reset-settings" data-help="${escapeHTML(row.help || '')}"><div class="s-info"><span class="s-label">${escapeHTML(row.label)}</span><small>Does not erase your records, unlocks or credits</small></div><span class="s-value"><span class="reset-chip">RESET</span></span><span class="s-hint">↺</span></button>`;
    }
    const val = this._formatSettingValue(row);
    const valueClass = row.kind === 'toggle' ? (val === 'ON' ? 'on' : 'off') : '';
    if (touch) {
      const label = escapeHTML(row.label);
      const key = `setting:${row.path}`;
      if (row.kind === 'range') {
        const cur = Number(row.path.split('.').reduce((o, k) => o[k], this.save.settings));
        const step = `data-path="${row.path}" data-kind="range" data-min="${row.min}" data-max="${row.max}" data-step="${row.step}"`;
        return `<div class="setting-row touch-row touch-range" data-focus data-focus-key="${key}" data-action="setting-adjust" ${step} data-dir="1" data-nav-adjust="1" data-help="${help}">
          <div class="s-top"><div class="s-info"><span class="s-label">${label}</span><small>${escapeHTML(row.help || '')}</small></div><span class="s-value">${escapeHTML(val)}</span></div>
          <div class="touch-ctl">
            <button type="button" class="touch-step" data-action="setting-adjust" ${step} data-dir="-1" aria-label="Decrease ${label}">−</button>
            <input class="setting-range" type="range" min="${row.min}" max="${row.max}" step="${row.step}" value="${cur}" data-path="${row.path}" aria-label="${label}">
            <button type="button" class="touch-step" data-action="setting-adjust" ${step} data-dir="1" aria-label="Increase ${label}">+</button>
          </div>
        </div>`;
      }
      if (row.kind === 'select' || row.kind === 'touchsteer') {
        const opts = (row.options || []).join(',');
        const a = `data-kind="${row.kind}" ${row.kind === 'touchsteer' ? '' : `data-path="${row.path}" `}data-options="${opts}"`;
        return `<div class="setting-row touch-row touch-select" data-focus data-focus-key="${key}" data-action="setting-adjust" ${a} data-dir="1" data-nav-adjust="1" data-help="${help}">
          <div class="s-info"><span class="s-label">${label}</span><small>${escapeHTML(row.help || '')}</small></div>
          <div class="touch-stepper">
            <button type="button" class="touch-step" data-action="setting-adjust" ${a} data-dir="-1" aria-label="Previous ${label}">‹</button>
            <span class="s-value">${escapeHTML(val)}</span>
            <button type="button" class="touch-step" data-action="setting-adjust" ${a} data-dir="1" aria-label="Next ${label}">›</button>
          </div>
        </div>`;
      }
      if (row.kind === 'toggle') {
        return `<div class="setting-row touch-row touch-toggle" data-focus data-focus-key="${key}" data-action="setting-adjust" data-path="${row.path}" data-kind="toggle" data-dir="1" data-nav-adjust="1" data-help="${help}">
          <div class="s-info"><span class="s-label">${label}</span><small>${escapeHTML(row.help || '')}</small></div>
          <div class="touch-switch-wrap"><span class="s-value ${valueClass}">${escapeHTML(val)}</span><span class="touch-switch ${val === 'ON' ? 'on' : ''}" aria-hidden="true"><i></i></span></div>
        </div>`;
      }
      // Fullscreen: one tap switches windowed / fullscreen.
      return `<button class="setting-row touch-tap" data-focus data-focus-key="${key}" data-action="setting-adjust" data-path="${row.path}" data-kind="${row.kind}" data-dir="1" data-nav-adjust="1" data-help="${help}">
        <div class="s-info"><span class="s-label">${label}</span><small>${escapeHTML(row.help || '')}</small></div>
        <span class="s-value">${escapeHTML(val)}</span><span class="s-hint"></span>
      </button>`;
    }
    const attrs = row.kind === 'range' ? `data-min="${row.min}" data-max="${row.max}" data-step="${row.step}"` : row.kind === 'select' ? `data-options="${row.options.join(',')}"` : '';
    return `<button class="setting-row" data-focus data-focus-key="setting:${row.path}" data-action="setting-adjust" data-path="${row.path}" data-kind="${row.kind}" ${attrs} data-dir="1" data-nav-adjust="1" data-help="${escapeHTML(row.help || '')}">
      <div class="s-info"><span class="s-label">${escapeHTML(row.label)}</span><small>${escapeHTML(row.help || '')}</small></div>
      <span class="s-value ${valueClass}">${escapeHTML(val)}</span>
      <span class="s-hint">‹ ›</span>
    </button>`;
  }

  showSettings(preferredKey = null, preserve = false) {
    this.hudActive = false;
    this.screen = 'settings';
    this.hideModals();
    const key = preferredKey || (preserve ? this.focus.captureKey() : null);
    const isSlots = this.settingsTab === 'slots';
    const rows = isSlots ? [] : this._settingsRows(this.settingsTab);
    if (!isSlots) this.slotConfirm = null;
    const tabIndex = SETTINGS_TABS.findIndex((t) => t.id === this.settingsTab);
    this._unmountReact();
    this.screenRoot.innerHTML = `
      <section class="screen settings-screen active">
        <div class="screen-head compact">
          <div><span class="eyebrow">SYSTEM CONFIGURATION // SAVED AUTOMATICALLY</span><h2>SETTINGS</h2></div>
          <div class="head-stats"><div><small>SECTION</small><b>${String(tabIndex + 1).padStart(2, '0')} / ${String(SETTINGS_TABS.length).padStart(2, '0')}</b></div><div><small>PROFILE</small><b>${isSlots ? 'SAVE SYSTEM V2' : 'LOCAL SAVE'}</b></div></div>
        </div>
        <div class="category-tabs">
          ${SETTINGS_TABS.map((t) => `<button class="tab-chip ${this.settingsTab === t.id ? 'active' : ''}" data-focus data-focus-key="stab:${t.id}" data-action="settings-tab" data-tab="${t.id}" data-help="Open ${t.label.toLowerCase()} settings.">${t.label}</button>`).join('')}
          <button class="tab-chip back-chip" data-focus data-focus-key="settings:back" data-action="go-main" data-help="Return to the main menu.">← MAIN MENU</button>
        </div>
        <div class="page-panel glass scroll-area settings-panel">
          <div class="settings-intro"><span class="eyebrow">${SETTINGS_TABS[tabIndex].label}</span><p>${this._settingsIntro(this.settingsTab)}</p></div>
          ${isSlots ? this._saveSlotsMarkup() : `<div class="settings-list">${rows.map((r) => this._settingRow(r)).join('')}</div>`}
          <div class="settings-foot">${isSlots
            ? (this._isTouchUI() ? 'Changes save immediately. Tap a slot button to save, load or delete.' : 'Changes save immediately. Press A or click a slot button. Overwrite, load and delete ask for a second press.')
            : (this._isTouchUI() ? 'Changes save immediately. Graphics settings apply live. Tap Main Menu to leave.' : 'Changes save immediately. Graphics settings apply live. Press B or click Main Menu to leave.')}</div>
        </div>
      </section>`;
    this._renderChrome();
    this.focus.refresh(key || `stab:${this.settingsTab}`);
  }

  // ---------------------------------------------------------------------------------------
  // Save slots (Settings -> Save Slots)
  // ---------------------------------------------------------------------------------------
  _slotDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(',', ' •').toUpperCase();
    } catch { return '—'; }
  }

  _saveSlotsMarkup() {
    const slots = this.game.saveManager.listSlots();
    return `<div class="slot-grid">${slots.map((s) => this._slotCard(s)).join('')}</div>`;
  }

  _slotCard(s) {
    const confirm = this.slotConfirm && this.slotConfirm.id === s.id ? this.slotConfirm : null;
    const cls = `slot-card ${s.active ? 'auto' : 'manual'} ${s.exists ? 'filled' : 'empty'} ${confirm ? 'confirming' : ''}`;
    const status = s.active
      ? (s.exists ? '<span class="slot-status on">ACTIVE • AUTOSAVED</span>' : '<span class="slot-status warn">NOT SAVING</span>')
      : s.exists && s.ok ? '<span class="slot-status on">SAVED</span>'
      : s.exists ? '<span class="slot-status bad">UNREADABLE</span>'
      : '<span class="slot-status">EMPTY</span>';
    let body = '';
    let actions = '';
    const sm = s.summary;
    if (s.exists && s.ok && sm) {
      const migrated = sm.migratedFrom ? `<span class="slot-migrated">TRANSFERRED FROM V${sm.migratedFrom}</span>` : '';
      body = `
        <div class="slot-car"><b>${escapeHTML(sm.car)}</b>${migrated}</div>
        <div class="slot-facts">
          <div><small>CREDITS</small><b>${formatScore(sm.credits)}</b></div>
          <div><small>VEHICLES</small><b>${sm.owned} / ${sm.totalCars}</b></div>
          <div><small>RACES + EVENTS</small><b>${formatNumber(sm.races)}</b></div>
          <div><small>LICENCE</small><b title="${escapeHTML(sm.licenceName)}">LV ${sm.licenceLevel}</b></div>
        </div>
        <div class="slot-saved">SAVED ${escapeHTML(this._slotDate(s.savedAt))}${s.bytes ? ` • ${Math.max(1, Math.round(s.bytes / 102.4) / 10)} KB` : ''}</div>`;
    } else if (s.exists && !s.ok) {
      body = `<div class="slot-error-line"><b>THIS SLOT CANNOT BE READ</b><p>${escapeHTML(s.error || 'The save data is damaged.')}</p></div>`;
    } else if (s.active) {
      body = `<div class="slot-empty-line"><b>NO AUTO SAVE YET</b><p>The game saves here automatically as you play.</p></div>`;
    } else {
      body = `<div class="slot-empty-line"><b>EMPTY SLOT</b><p>Save a copy of your current progress here.</p></div>`;
    }
    if (s.active) {
      actions = `<div class="slot-actions slot-note">${s.error ? escapeHTML(s.error) : 'The game writes to this slot automatically.'}</div>`;
    } else if (confirm) {
      const op = confirm.op;
      const question = op === 'save' ? `OVERWRITE ${s.label}?` : op === 'load' ? `LOAD ${s.label}?` : `DELETE ${s.label}?`;
      const detail = op === 'save' ? 'The saved copy in this slot is replaced with your current progress.'
        : op === 'load' ? 'Your current AUTO save is replaced by this slot (the previous AUTO save is kept as a backup copy).'
        : 'The saved copy in this slot is erased. This cannot be undone.';
      actions = `
        <div class="slot-confirm-box"><b>${question}</b><p>${detail}</p>
          <div class="slot-btns">
            <button type="button" class="slot-btn danger" data-focus data-focus-key="slot-confirm:${s.id}" data-action="slot-${op}" data-slot="${s.id}" data-help="Confirm: ${escapeHTML(question)}">CONFIRM</button>
            <button type="button" class="slot-btn" data-focus data-focus-key="slot-cancel:${s.id}" data-action="slot-cancel" data-slot="${s.id}" data-op="${op}" data-help="Keep this slot as it is.">CANCEL</button>
          </div>
        </div>`;
    } else {
      const canLoad = s.exists;
      actions = `
        <div class="slot-btns">
          <button type="button" class="slot-btn primary" data-focus data-focus-key="slot-save:${s.id}" data-action="slot-save" data-slot="${s.id}" data-help="${s.exists ? `Replace ${s.label} with your current progress.` : `Copy your current progress into ${s.label}.`}">${s.exists ? 'OVERWRITE' : 'SAVE HERE'}</button>
          <button type="button" class="slot-btn${canLoad ? '' : ' disabled'}" data-focus data-focus-key="slot-load:${s.id}" data-action="slot-load" data-slot="${s.id}" data-help="${canLoad ? `Make ${s.label} the active save.` : `${s.label} is empty.`}">LOAD</button>
          <button type="button" class="slot-btn${canLoad ? ' danger' : ' disabled'}" data-focus data-focus-key="slot-delete:${s.id}" data-action="slot-delete" data-slot="${s.id}" data-help="${canLoad ? `Erase ${s.label}.` : `${s.label} is empty.`}">DELETE</button>
        </div>`;
    }
    return `
      <article class="${cls}" data-slot-card="${s.id}">
        <header class="slot-head"><b>${s.label}</b>${status}</header>
        <div class="slot-body">${body}</div>
        ${actions}
      </article>`;
  }

  // ---------------------------------------------------------------------------------------
  // Save gate (shown before the opening splash when a 1.0 save is found)
  // ---------------------------------------------------------------------------------------
  hideSaveGate() {
    this.saveGate = null;
    if (this.gateRoot) this.gateRoot.innerHTML = '';
    this._refreshChromeVisibility();
  }

  _handleSaveGateInput(events) {
    if (!this.saveGate || this.saveGate.phase === 'progress') return;
    for (const ev of events) {
      if (ev.type === 'nav') this.focus.move(ev.dir);
      else if (ev.type === 'confirm') {
        const now = performance.now();
        if (now - this._lastConfirmAt < 170) continue;
        this._lastConfirmAt = now;
        this.focus.activate();
      }
      // Back does nothing here: the player must choose transfer or a new save.
    }
  }

  /** Render one save-gate phase. state: { phase, option, summary, result } */
  showSaveGate(state) {
    if (!this.gateRoot) return;
    const prev = this.saveGate || {};
    const gate = this.saveGate = { ...prev, ...state };
    const phase = gate.phase;
    const isTransfer = gate.option === 'transfer';
    const optionWord = isTransfer ? 'TRANSFER' : 'NEW SAVE';
    let inner = '';
    let focusKey = 'savegate:transfer';
    if (phase === 'choice') {
      const sum = gate.summary || {};
      const problem = sum.problem ? `<div class="sg-problem"><b>THE OLD SAVE MAY NOT TRANSFER</b><p>${escapeHTML(sum.problem)}</p></div>` : '';
      inner = `
        <span class="eyebrow">SAVE SYSTEM 2.0 // OLD SAVE FOUND</span>
        <h2 id="savegate-title">TRANSFER YOUR SAVE?</h2>
        <p class="savegate-lead">A save from the previous version of VANTAGE was found on this device. Move it into the new save system, or start again from zero.</p>
        <div class="savegate-old">
          <div class="sg-old-head"><span>OLD SAVE • VERSION ${sum.version ?? 1}</span><b>DATA FOUND</b></div>
          <div class="sg-old-grid">
            <div><small>CREDITS</small><b>${sum.credits != null ? formatScore(sum.credits) : '—'}</b></div>
            <div><small>VEHICLES</small><b>${sum.cars != null ? `${sum.cars} / ${VEHICLES.length}` : '—'}</b></div>
            <div><small>RACES + EVENTS</small><b>${sum.races != null ? formatNumber(sum.races) : '—'}</b></div>
            <div><small>MISSIONS WON</small><b>${sum.missions != null ? formatNumber(sum.missions) : '—'}</b></div>
          </div>
          ${sum.car ? `<div class="sg-old-car">LAST CAR <b>${escapeHTML(sum.car)}</b>${sum.createdAt ? ` • CREATED ${escapeHTML(formatDate(sum.createdAt))}` : ''}</div>` : ''}
        </div>
        ${problem}
        <p class="savegate-warn"><b>Transfer</b> upgrades the old save to v2 and keeps a backup copy of the original. <b>Start a new save</b> keeps the old save as an archived backup and gives you a fresh profile. Nothing changes until you choose.</p>
        <div class="savegate-actions">
          <button type="button" class="btn primary" data-focus data-focus-key="savegate:transfer" data-action="savegate-transfer" data-help="Upgrade the old save and keep all of its progress.">TRANSFER MY SAVE</button>
          <button type="button" class="btn secondary" data-focus data-focus-key="savegate:new" data-action="savegate-new" data-help="Archive the old save as a backup and start a fresh profile.">START A NEW SAVE</button>
        </div>
        <p class="savegate-foot"><kbd>◀</kbd><kbd>▶</kbd><kbd>▲</kbd><kbd>▼</kbd> CHOOSE <span class="sep"></span> <kbd>A</kbd> / <kbd>ENTER</kbd> SELECT</p>`;
    } else if (phase === 'progress') {
      const labels = SAVE_GATE_STEPS[gate.option === 'transfer' ? 'transfer' : 'fresh'];
      gate.stepStates = labels.map(() => ({ status: 'pending', detail: '' }));
      inner = `
        <span class="eyebrow">SAVE SYSTEM 2.0 // ${optionWord}</span>
        <h2 id="savegate-title">${isTransfer ? 'TRANSFERRING SAVE' : 'CREATING NEW SAVE'}</h2>
        <div class="sg-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="sg-progress">
          <div class="sg-bar"><i id="sg-bar-fill"></i></div><b id="sg-pct">0%</b>
        </div>
        <ol class="sg-steps" id="sg-steps">
          ${labels.map((label, i) => `<li data-step="${i}" class="pending"><span class="sg-dot" aria-hidden="true"></span><div><b>${escapeHTML(label)}</b><small></small></div></li>`).join('')}
        </ol>
        <p class="savegate-foot">Keep this tab open until the save is verified.</p>`;
    } else if (phase === 'done') {
      const sm = gate.result?.summary || {};
      focusKey = 'savegate:continue';
      inner = `
        <span class="eyebrow">SAVE SYSTEM 2.0 // COMPLETE</span>
        <h2 id="savegate-title">${isTransfer ? 'SAVE TRANSFERRED' : 'NEW SAVE READY'}</h2>
        <div class="sg-result ok">
          <div class="sg-result-mark" aria-hidden="true">✓</div>
          <div>
            <b>${isTransfer ? 'Your old progress is now on the new save system.' : 'Your new profile is ready.'}</b>
            <p>${escapeHTML(sm.car || 'Falcon S')} • ${sm.owned ?? 0} / ${sm.totalCars ?? VEHICLES.length} vehicles • ${formatScore(sm.credits ?? 0)} CR • ${formatNumber(sm.races ?? 0)} races + events</p>
            <p class="muted">${isTransfer ? `Upgraded from v${sm.migratedFrom ?? 1} to v2. The original old save is archived as a backup.` : 'The old save is archived as a backup.'} The game saves automatically from now on.</p>
          </div>
        </div>
        <div class="savegate-actions">
          <button type="button" class="btn primary" data-focus data-focus-key="savegate:continue" data-action="savegate-continue" data-help="Continue to the opening splash and the title screen.">CONTINUE</button>
        </div>`;
    } else {
      // Error: list the reason and offer a retry, a new save (after a failed transfer) or offline play.
      focusKey = 'savegate:retry';
      const res = gate.result || {};
      inner = `
        <span class="eyebrow">SAVE SYSTEM 2.0 // ERROR</span>
        <h2 id="savegate-title">${isTransfer ? 'TRANSFER FAILED' : 'NEW SAVE FAILED'}</h2>
        <div class="sg-result bad">
          <div class="sg-result-mark" aria-hidden="true">!</div>
          <div>
            <b>What happened</b>
            <p class="sg-reason" id="sg-reason">${escapeHTML(res.reason || 'The save could not be completed.')}</p>
            <p class="muted">Reason code: ${escapeHTML(res.code || 'UNKNOWN')}. ${res.code === 'LEGACY_DAMAGED' ? 'Your original old save is untouched.' : 'Your old save was not changed.'}</p>
          </div>
        </div>
        <div class="savegate-actions">
          <button type="button" class="btn primary" data-focus data-focus-key="savegate:retry" data-action="savegate-retry" data-help="Try the same option again.">TRY AGAIN</button>
          ${isTransfer
            ? `<button type="button" class="btn secondary" data-focus data-focus-key="savegate:new" data-action="savegate-new" data-help="Archive the old save as a backup and start a fresh profile.">START A NEW SAVE</button>`
            : `<button type="button" class="btn ghost" data-focus data-focus-key="savegate:offline" data-action="savegate-offline" data-help="Play without saving. Progress is lost when the page closes.">PLAY WITHOUT SAVING</button>`}
        </div>
        <p class="savegate-foot"><kbd>◀</kbd><kbd>▶</kbd><kbd>▲</kbd><kbd>▼</kbd> CHOOSE <span class="sep"></span> <kbd>A</kbd> / <kbd>ENTER</kbd> SELECT</p>`;
    }
    this.gateRoot.innerHTML = `
      <div class="modal-layer savegate-layer open" role="dialog" aria-modal="true" aria-labelledby="savegate-title">
        <div class="modal-backdrop"></div>
        <div class="modal savegate-modal glass">${inner}</div>
      </div>`;
    this._refreshChromeVisibility();
    this.focus.refresh(focusKey);
  }

  /** In-place progress update during a transfer / new save. */
  updateSaveGateProgress(step) {
    const gate = this.saveGate;
    if (!gate || gate.phase !== 'progress' || !step) return;
    const states = gate.stepStates || (gate.stepStates = []);
    const total = Math.max(1, step.total || states.length || 1);
    if (step.index >= 0 && step.index < total) {
      const prev = states[step.index] || { status: 'pending', detail: '' };
      states[step.index] = { status: step.status === 'done' || step.status === 'error' ? step.status : 'active', detail: step.detail || prev.detail || '' };
    }
    const list = this.gateRoot?.querySelector('#sg-steps');
    if (list) {
      states.forEach((s, i) => {
        const li = list.querySelector(`li[data-step="${i}"]`);
        if (!li) return;
        li.className = s.status;
        const small = li.querySelector('small');
        if (small) small.textContent = s.detail || '';
      });
    }
    const done = states.filter((s) => s.status === 'done').length;
    const pct = step.status === 'complete' ? 100 : Math.round(Math.min(1, (done + (states.some((s) => s.status === 'active') ? 0.4 : 0)) / total) * 100);
    const fill = this.gateRoot?.querySelector('#sg-bar-fill');
    const label = this.gateRoot?.querySelector('#sg-pct');
    const bar = this.gateRoot?.querySelector('#sg-progress');
    if (fill) fill.style.width = `${pct}%`;
    if (label) label.textContent = `${pct}%`;
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
  }

  _settingsIntro(tab) {
    return {
      graphics: 'Scale the renderer to your hardware. Resolution, shadow, reflection, texture and bloom settings apply immediately. VSync is controlled by the browser compositor.',
      audio: 'Five independent volume buses. Engine and environment layers use the engine and environment buses; Music Rally soundtracks follow the music bus.',
      gameplay: 'Tune steering, camera and impact feedback. These values do not change vehicle performance or VPI.',
      controls: this._isTouchUI()
        ? 'Choose the on-screen touch steering control here. Stick deadzone and steering curve tune a connected gamepad. Keyboard bindings can be changed on a device with a keyboard.'
        : 'Keyboard bindings are remappable. The controller uses the standard gamepad layout, with deadzone, steering curve and rumble controls.',
      slots: 'The game keeps saving to the AUTO slot automatically. Copy your progress into SLOT 1, 2 or 3 as a backup, load a slot to make it the active save, or delete slots you no longer need. Loading a slot replaces the AUTO slot; the previous AUTO save is kept as a backup copy.'
    }[tab] || '';
  }

  adjustFocused(el, dir) {
    this.adjustSetting(el, dir);
  }

  adjustSetting(el, dir) {
    const s = this.save.settings;
    const kind = el.dataset.kind;
    const path = el.dataset.path;
    if (kind === 'touchsteer') {
      const idx = (TOUCH_STEER_MODES.indexOf(this.touchSteerMode) + dir + TOUCH_STEER_MODES.length) % TOUCH_STEER_MODES.length;
      this.setTouchSteerMode(TOUCH_STEER_MODES[idx]);
      this.game.audio.sfx('move');
      this.showSettings('setting:touchSteer', true);
      return;
    }
    if (kind === 'fullscreen') { this._toggleFullscreen(); return; }
    if (!path) return;
    const seg = path.split('.');
    let obj = s;
    for (let i = 0; i < seg.length - 1; i++) obj = obj[seg[i]];
    const key = seg[seg.length - 1];
    const cur = obj[key];
    if (kind === 'range') {
      const min = parseFloat(el.dataset.min), max = parseFloat(el.dataset.max), step = parseFloat(el.dataset.step);
      let val = Number(cur) + step * dir;
      val = Math.min(max, Math.max(min, Math.round(val / step) * step));
      val = Math.round(val * 1000) / 1000;
      if (val === cur) { this.game.audio.sfx('lock'); return; }
      obj[key] = val;
    } else if (kind === 'toggle') {
      obj[key] = !cur;
    } else if (kind === 'select') {
      const options = el.dataset.options.split(',');
      let idx = options.indexOf(String(cur));
      if (idx < 0) idx = 0;
      idx = (idx + dir + options.length) % options.length;
      obj[key] = path === 'graphics.fpsLimit' ? Number(options[idx]) : options[idx];
    }
    this.game.applySettings();
    this.game.audio.sfx('move');
    this.showSettings(`setting:${path}`, true);
  }

  async _toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      this.game.audio.sfx('lock');
      this.toast('The browser would not enter fullscreen. Check site permissions or use F11.', 'error');
    }
  }

  startRemap(action) {
    this.remapping = { action, previous: this.save.settings.controls.keyboard[action] };
    const label = KEYBOARD_ACTIONS.find((a) => a.id === action)?.label || action;
    this.remapRoot.innerHTML = `<div class="remap-layer open"><div class="remap-box glass"><span class="eyebrow">KEYBOARD BINDING</span><h3>PRESS A KEY</h3><p>Set the new key for <b>${escapeHTML(label)}</b>.</p><kbd>ESC</kbd><small>to cancel</small></div></div>`;
    this._remapHandler = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') { this._cancelRemap(); return; }
      const kb = this.save.settings.controls.keyboard;
      const old = kb[action];
      for (const k of Object.keys(kb)) if (kb[k] === e.code && k !== action) kb[k] = old;
      kb[action] = e.code;
      this._finishRemap();
    };
    window.addEventListener('keydown', this._remapHandler, true);
  }

  _cancelRemap() {
    if (this._remapHandler) window.removeEventListener('keydown', this._remapHandler, true);
    this._remapHandler = null;
    const action = this.remapping?.action;
    this.remapping = null;
    this.remapRoot.innerHTML = '';
    this.game.audio.sfx('back');
    if (this.screen === 'settings') this.showSettings(`key:${action}`, true);
  }

  _finishRemap() {
    if (this._remapHandler) window.removeEventListener('keydown', this._remapHandler, true);
    this._remapHandler = null;
    const action = this.remapping?.action;
    this.remapping = null;
    this.remapRoot.innerHTML = '';
    this.game.applySettings();
    this.game.audio.sfx('confirm');
    const key = prettyKey(this.save.settings.controls.keyboard[action]);
    this.toast(`${KEYBOARD_ACTIONS.find((a) => a.id === action)?.label || action}: ${key}`, 'success');
    if (this.screen === 'settings') this.showSettings(`key:${action}`, true);
  }

  // ---------------------------------------------------------------------------------------
  // Credits
  // ---------------------------------------------------------------------------------------
  showCredits() {
    this.hudActive = false;
    this.screen = 'credits';
    this.hideModals();
    this._unmountReact();
    this.screenRoot.innerHTML = `
      <section class="screen credits-screen active">
        <div class="screen-head compact">
          <div><span class="eyebrow">PRODUCTION NOTES // BUILD 2.0</span><h2>CREDITS</h2></div>
          <div class="head-stats"><div><small>ENGINE</small><b>THREE.JS / WEBGL</b></div><div><small>BUILD</small><b>VITE</b></div></div>
        </div>
        <div class="page-panel glass scroll-area credits-panel">
          <div class="credits-grid">
            <article class="credit-card">
              <span class="eyebrow">VANTAGE: RACE CLUB</span>
              <h3>An original arcade racing production</h3>
              <p>VANTAGE: Race Club is a controller-first 3D arcade racer built as a modular, data-driven production. Vehicle handling, time attack, ghosts, missions, VPI, VXP, Music Rally and the showroom are separate systems that share one save profile.</p>
              <p>Design direction: the presentation polish of a premium automotive showcase, the confident cornering of classic arcade racers, clear vehicle archetypes, and repeatable time-trial challenges.</p>
            </article>
            <article class="credit-card">
              <span class="eyebrow">TECHNOLOGY</span>
              <h3>Built for the browser</h3>
              <ul>
                <li><b>Rendering:</b> Three.js, WebGL 2, ACES tone mapping, PMREM reflections, HDR bloom, dynamic vehicle shadows.</li>
                <li><b>Physics:</b> Fixed 120 Hz arcade model with tire grip, drift, momentum, surfaces and barrier response.</li>
                <li><b>Audio:</b> supplied menu tracks, sound effects and engine loops are preloaded at boot. Menu tracks are sequenced without gaps on the Web Audio clock; supplied SFX are balanced by loudness. Each combustion engine profile plays recorded low-rpm and high-rpm loops (CC0 "Car Engine Sounds" library on the Internet Archive) with playback rate, crossfade and filtering driven by RPM and throttle. The electric profile, tires, countdown/beat cues and fallback room/race music are synthesised at runtime.</li>
                <li><b>Save data:</b> Local storage profile with records, snapshots, ghosts, settings and progression.</li>
                <li><b>Fonts:</b> Barlow Condensed and Inter (SIL Open Font License).</li>
              </ul>
            </article>
            <article class="credit-card">
              <span class="eyebrow">VEHICLES &amp; CIRCUITS</span>
              <h3>Original, procedural and data-driven</h3>
              <p>All 14 vehicles, seven classes, five circuits and themed worlds are original. Vehicle models are generated in code with distinct proportions and silhouettes. Circuits are closed spline layouts with curbs, barriers, checkpoints, tunnels and theme scenery.</p>
              <p>Vehicle classes describe identity and handling. <b>VPI</b> measures calculated performance potential. <b>VXP</b> tracks familiarity and never changes performance. Event restrictions and medal thresholds come from editable data files.</p>
            </article>
            <article class="credit-card">
              <span class="eyebrow">MUSIC RALLY</span>
              <h3>The Shattering Circle // 90–225 BPM</h3>
              <p>The Music Rally system is built around an expandable music database. Every song carries its own metrical map. <b>The Shattering Circle</b> (Heaven Pierce Her, ULTRAKILL Fraud OST) plays 179 bars in 6:03 with 14 time signatures (15/8, 13/8, 14/8, 11/8, 7/8, 5/8, 6/8, 11/4, 9/4, 8/4, 6/4, 5/4, 4/4, 2/4), 63 time-signature changes and tempo at 90, 113, 180 and 225 BPM. The map was measured from the supplied MIDI file; one beat is the denominator note of the active signature, so the beat strip and section lights follow every change.</p>
              <p><b>TabloidJargonPress</b> (133 BPM, 4/4, 40 measures, one beat about 451.13 ms and one measure about 1.805 s) is configured as the first mission. Its audio file is not in this build yet, so it runs on a clearly labelled live beat clock until <code>public/audio/tabloidjargonpress.ogg</code> or <code>.mp3</code> is added.</p>
            </article>
            <article class="credit-card">
              <span class="eyebrow">ASSET STATUS</span>
              <h3>Clear notes on what is generated</h3>
              <ul>
                <li><b>Main menu music:</b> supplied titleintro, introtransistion and titlemain loops. First main-menu visit plays the one-time sequence; later visits play titlemain. Room tracks can be mapped per room; until then the procedural loop plays.</li>
                <li><b>Music Rally soundtrack:</b> <code>theshatteringcircle.ogg</code> for The Shattering Circle, preloaded at boot and synced to its MIDI-derived beat grid (179 measures, ten sections). TabloidJargonPress awaits its audio file and runs on the labelled beat clock; no substitute music is played.</li>
                <li><b>Sound effects:</b> supplied pack of 23 files, preloaded at boot. Covers menu move, tab, confirm, back, negative, positive, major room enter/back, important enter, message, buy, unlock, rare unlock, achievement, finish/champion jingles, applause, crowd boo, ghost view and the scroll/ticker click. Tire, countdown, go, checkpoint, collision and beat cues stay synthesised.</li>
                <li><b>Engine sounds:</b> 12 loops cut from the CC0 1.0 <i>Car Engine Sounds</i> collection (Internet Archive, item car-engines; uploaded by JasonBurke). Low-rpm and high-rpm loops for the inline-4, turbo inline-4, flat-6, V8, high-rev V8 and V12 profiles come from Honda Civic Type R, Lancia Delta HF Integrale, Porsche Cayman S, Dodge Challenger Hellcat, McLaren 720S and Aston Martin Vulcan recordings. The EV profile stays synthesised.</li>
                <li><b>Ticker clicks:</b> the scroll click also plays for each item passed when a list scrolls to a new focus, and for each step when reward, credit or VPI numbers roll to their final value.</li>
                <li><b>Other music:</b> race music and rooms without a supplied track are generated at runtime.</li>
                <li><b>Scenery &amp; vehicles:</b> procedural geometry and canvas textures. No third-party art assets.</li>
                <li><b>Controller:</b> standard gamepad mapping, hot-plug handling, rumble where supported. Button remapping is available for keyboard; controller layout is fixed to the standard map.</li>
                <li><b>Online services:</b> none. Leaderboards are local with snapshots ready for a future online layer.</li>
              </ul>
            </article>
            <article class="credit-card">
              <span class="eyebrow">CONTROLS</span>
              <h3>Controller first. Keyboard always ready.</h3>
              <div class="control-table">
                <div><kbd>RT</kbd> / <kbd>W</kbd><span>Throttle</span></div>
                <div><kbd>LT</kbd> / <kbd>S</kbd><span>Brake / reverse</span></div>
                <div><kbd>Left stick</kbd> / <kbd>A D</kbd><span>Steer</span></div>
                <div><kbd>A</kbd> / <kbd>Space</kbd><span>Handbrake / drift</span></div>
                <div><kbd>Y</kbd> / <kbd>R</kbd><span>Reset to track</span></div>
                <div><kbd>Start</kbd> / <kbd>Esc</kbd><span>Pause</span></div>
                <div><kbd>LB RB</kbd> / <kbd>Q E</kbd><span>Switch tabs or categories</span></div>
              </div>
            </article>
          </div>
          <div class="credits-actions"><button class="btn primary small" data-focus data-focus-key="credits:back" data-action="credits-back" data-help="Return to the main menu.">← BACK TO MAIN MENU</button></div>
        </div>
      </section>`;
    this._renderChrome();
    this.focus.refresh('credits:back');
  }

  // ---------------------------------------------------------------------------------------
  // Race HUD
  // ---------------------------------------------------------------------------------------
  _hudMarkup(info) {
    const accent = info.trackDef?.accent || '#38b6ff';
    const music = info.isMusic;
    const beats = Math.max(1, info.beatsPerMeasure || 4);
    const totalMeasures = info.totalMeasures || 0;
    return `
      <div class="race-hud" id="hud-inner" style="--hud-accent:${accent};--speed-v:0">
        <div class="hud-speed-fx" aria-hidden="true"></div>
        <div class="hud-flash" id="hud-flash" aria-hidden="true"></div>
        <div class="hud-top">
          <div class="hud-event"><span class="hud-label">${escapeHTML(info.eyebrow || 'EVENT')}</span><b>${escapeHTML(info.eventName || '')}</b><small>${escapeHTML(info.subtitle || '')}</small></div>
          <div class="hud-timer"><span class="hud-label">RACE TIME</span><b id="hud-time">00:00.000</b><div class="hud-delta" id="hud-delta"></div></div>
          <div class="hud-objective"><span class="hud-label" id="hud-obj-label">LAP</span><b id="hud-obj-main">1<span>/2</span></b><small id="hud-obj-sub">CP 0/0</small></div>
        </div>
        <div class="hud-left">
          <div class="hud-map"><canvas id="hud-map" width="240" height="150"></canvas><div class="hud-map-meta"><span>${escapeHTML(info.trackName || '')}</span><span id="hud-map-progress">0%</span></div></div>
          <div class="hud-laptimes" id="hud-laptimes"></div>
          <div class="hud-toasts" id="hud-toasts"></div>
        </div>
        ${music ? `
        <div class="rally-panel" id="hud-rally" style="--sec-accent:${accent}">
          <div class="rally-head"><span>MUSIC RALLY // LIVE BEAT</span><em id="hud-rally-mode">READY</em></div>
          <div class="rally-section-row"><b id="hud-rally-section">STANDBY</b><span id="hud-rally-measure">MEASURE 0 / ${totalMeasures}</span></div>
          <div class="rally-beats" id="hud-rally-beats">${Array.from({ length: beats }, (_, i) => `<i class="${i === 0 ? 'downbeat' : ''}"></i>`).join('')}</div>
          <div class="rally-progress"><i id="hud-rally-fill"></i></div>
          <div class="rally-score-row"><div><small>RALLY SCORE</small><b id="hud-rally-score">0</b></div><div class="rally-right"><small>TIME LEFT</small><b id="hud-rally-left">00:00</b></div></div>
          <div class="rally-warning" id="hud-rally-warning"></div>
        </div>` : ''}
        <div class="drift-panel" id="hud-drift"><span class="hud-label">DRIFT SCORE</span><b id="hud-drift-score">0</b><div class="drift-meter"><i id="hud-drift-fill"></i></div><small id="hud-drift-sub">HOLD THE ANGLE TO BUILD THE COMBO</small></div>
        <div class="hud-center">
          <div class="hud-countdown" id="hud-countdown"></div>
          <div class="hud-wrongway" id="hud-wrongway">WRONG WAY</div>
          <div class="hud-section" id="hud-section"><small>MUSIC SECTION</small><b></b></div>
        </div>
        <div class="hud-speedo">
          <svg viewBox="0 0 280 170" class="speed-svg" aria-hidden="true">
            <path class="speed-bg" d="M 30 148 A 110 110 0 0 1 250 148" pathLength="100" />
            <path class="speed-fill" id="hud-speed-fill" d="M 30 148 A 110 110 0 0 1 250 148" pathLength="100" />
          </svg>
          <div class="speed-main"><b id="hud-speed">000</b><span>KM/H</span></div>
          <div class="speed-info">
            <div><small>GEAR</small><b id="hud-gear">1</b></div>
            <div><small>TOP SPEED</small><b><span id="hud-top">0</span><em>KM/H</em></b></div>
            <div><small>BEST LAP</small><b id="hud-bestlap">--</b></div>
          </div>
          <div class="speed-pedals"><span class="thr"><i id="hud-throttle"></i></span><span class="brk"><i id="hud-brake"></i></span></div>
        </div>
        <div class="hud-hint">W / RT THROTTLE &nbsp;•&nbsp; S / LT BRAKE &nbsp;•&nbsp; SPACE / A HANDBRAKE &nbsp;•&nbsp; R / Y RESET &nbsp;•&nbsp; ESC / START PAUSE</div>
        <div class="touch-controls" id="touch-controls" data-steer-mode="slider">
          <div class="tc-steer-zone">
            <div class="tc-steer-bar">
              <button class="tc-chip tc-mode" data-touch="steer-mode" aria-label="Change steering control"><span>STEER</span><b id="tc-mode-label">SLIDER</b><i aria-hidden="true">⇄</i></button>
              <button class="tc-chip tc-reset" data-touch="reset" aria-label="Reset to track"><span aria-hidden="true">↺</span></button>
            </div>
            <div class="tc-steer-widget">
              <div class="tc-slider" data-steer-panel="slider" data-steer-surface="slider">
                <div class="tc-slider-rail" role="slider" aria-label="Steering slider, centred" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="0">
                  <span class="tc-slider-fill l" aria-hidden="true"></span>
                  <span class="tc-slider-fill r" aria-hidden="true"></span>
                  <span class="tc-slider-notch" aria-hidden="true"></span>
                  <span class="tc-slider-knob" aria-hidden="true"><i></i></span>
                </div>
              </div>
              <div class="tc-steer-buttons" data-steer-panel="buttons">
                <button class="tc-btn tc-left" data-touch="left" aria-label="Steer left">◀</button>
                <button class="tc-btn tc-right" data-touch="right" aria-label="Steer right">▶</button>
              </div>
              <div class="tc-wheel" data-steer-panel="wheel" data-steer-surface="wheel" role="slider" aria-label="Steering wheel, centred" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="0">
                <div class="tc-wheel-rot">
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <defs>
                      <linearGradient id="tcwRim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2fbff"/><stop offset="0.45" stop-color="#8fb4cf"/><stop offset="1" stop-color="#1a2a3a"/></linearGradient>
                      <radialGradient id="tcwHub" cx="0.35" cy="0.28" r="0.85"><stop offset="0" stop-color="#2f465e"/><stop offset="1" stop-color="#070c13"/></radialGradient>
                    </defs>
                    <circle cx="60" cy="60" r="49" fill="none" stroke="rgba(3,6,10,0.72)" stroke-width="18"/>
                    <circle cx="60" cy="60" r="49" fill="none" stroke="url(#tcwRim)" stroke-width="13"/>
                    <circle cx="60" cy="60" r="55" fill="none" stroke="rgba(69,232,255,0.35)" stroke-width="1.4"/>
                    <rect x="19" y="55.5" width="26" height="9" rx="4.5" fill="url(#tcwRim)"/>
                    <rect x="75" y="55.5" width="26" height="9" rx="4.5" fill="url(#tcwRim)"/>
                    <rect x="55.5" y="75" width="9" height="26" rx="4.5" fill="url(#tcwRim)"/>
                    <circle cx="60" cy="60" r="17" fill="url(#tcwHub)" stroke="rgba(69,232,255,0.55)" stroke-width="2"/>
                    <path d="M52.5 55.5 L60 66 L67.5 55.5" fill="none" stroke="#45e8ff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
                    <rect x="57.4" y="2" width="5.2" height="15" rx="2.6" fill="#45e8ff"/>
                  </svg>
                </div>
              </div>
            </div>
          </div>
          <div class="tc-pedals">
            <button class="tc-btn tc-hbrake" data-touch="handbrake" aria-label="Handbrake">DRIFT</button>
            <button class="tc-btn tc-brake" data-touch="brake" aria-label="Brake">BRAKE</button>
            <button class="tc-btn tc-gas" data-touch="throttle" aria-label="Throttle">GAS</button>
          </div>
          <button class="tc-btn tc-pause" data-touch="pause" aria-label="Pause"></button>
        </div>
      </div>`;
  }

  showHud(info) {
    this.hideModals();
    this.hudActive = true;
    // Story intro race: the HUD waits, hidden, until the camera eases back to the car.
    this.root.classList.toggle('hud-wait', !!info.hudWait);
    this._hudBeforePause = false;
    this.screen = 'race';
    this.resultOpen = false;
    this.pauseOpen = false;
    this.currentHud = null;
    this.raceGeo = info.geo;
    this.raceCheckpoints = info.checkpoints || [];
    this.raceInfo = info;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of info.geo.samples) {
      minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
      minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
    }
    this._mapInfo = { minX, maxX, minZ, maxZ, w: 240, h: 150, pad: 16 };
    this._unmountReact();
    this.screenRoot.innerHTML = '';
    this.hudRoot.innerHTML = this._hudMarkup(info);
    // Touch steering widget: restore the saved mode and centre the slider / wheel.
    this._touchSteerDrag = null;
    this._lastTouchSteer = 0;
    this._touchRoot = document.getElementById('touch-controls');
    this._applyTouchSteerMode();
    this._applyTouchSteerVisual(0);
    this.game.input.setTouchSteer?.(0);
    this.hudEl = {};
    for (const id of ['hud-inner', 'hud-flash', 'hud-time', 'hud-delta', 'hud-obj-label', 'hud-obj-main', 'hud-obj-sub', 'hud-map', 'hud-map-progress', 'hud-laptimes', 'hud-toasts', 'hud-rally', 'hud-rally-mode', 'hud-rally-section', 'hud-rally-measure', 'hud-rally-beats', 'hud-rally-fill', 'hud-rally-score', 'hud-rally-left', 'hud-rally-warning', 'hud-drift', 'hud-drift-score', 'hud-drift-fill', 'hud-drift-sub', 'hud-countdown', 'hud-wrongway', 'hud-section', 'hud-speed', 'hud-speed-fill', 'hud-gear', 'hud-top', 'hud-bestlap', 'hud-throttle', 'hud-brake']) {
      this.hudEl[id] = document.getElementById(id);
    }
    this._hudCache = {};
    this._lastCountdownText = '';
    this._lastBeat = -1;
    if (this.hudEl['hud-rally-beats']) this._beatEls = Array.from(this.hudEl['hud-rally-beats'].children);
    else this._beatEls = [];
    this._renderChrome();
  }

  _setHudText(key, value) {
    if (this._hudCache[key] === value) return;
    this._hudCache[key] = value;
    const el = this.hudEl?.[key];
    if (el) el.textContent = value;
  }

  updateHud(hud) {
    if (!this.hudActive || !this.hudEl) return;
    this.currentHud = hud;
    if (hud.hudReveal === null || hud.hudReveal === undefined) this.root.classList.remove('hud-wait');
    else this.root.classList.toggle('hud-wait', !hud.hudReveal);
    const e = this.hudEl;
    this._setHudText('hud-time', formatTime(hud.timeMs));

    // Ghost / PB delta line.
    let deltaText = '';
    let deltaClass = 'hud-delta';
    if (hud.isMusic) {
      deltaText = hud.previousBest != null ? `BEST ${formatScore(hud.previousBest)}` : 'SET THE FIRST RALLY SCORE';
    } else if (hud.ghostActive && hud.delta != null) {
      deltaText = `${formatDelta(hud.delta)} VS PB GHOST`;
      deltaClass += hud.delta <= 0 ? ' ahead' : ' behind';
    } else if (hud.previousBest != null) {
      deltaText = `PB ${hud.scoreType === 'time' ? formatTimeShort(hud.previousBest) : formatThreshold(hud.previousBest, hud.scoreType)}  //  NO GHOST YET`;
    } else {
      deltaText = 'FIRST RUN  //  SET THE BENCHMARK';
    }
    if (this._hudCache.delta !== deltaText + deltaClass) {
      this._hudCache.delta = deltaText + deltaClass;
      e['hud-delta'].textContent = deltaText;
      e['hud-delta'].className = deltaClass;
    }

    // Lap / objective block.
    let objLabel = 'LAP', objMain = `${hud.lap}<span>/${hud.totalLaps}</span>`, objSub = `CP ${hud.cp}/${hud.cpCount}`;
    if (hud.isMusic) {
      objLabel = 'RALLY LOOP';
      objMain = `${hud.lapsDone + 1}`;
      objSub = `CHECKPOINT ${hud.cp}/${hud.cpCount}`;
    } else if (hud.isMusic === false) {
      objSub = `CHECKPOINT ${hud.cp}/${hud.cpCount}`;
    }
    if (this._hudCache.obj !== objLabel + objMain + objSub) {
      this._hudCache.obj = objLabel + objMain + objSub;
      e['hud-obj-label'].textContent = objLabel;
      e['hud-obj-main'].innerHTML = objMain;
      e['hud-obj-sub'].textContent = objSub;
    }
    this._setHudText('hud-speed', String(Math.max(0, Math.round(hud.speedKmh))).padStart(3, '0'));
    this._setHudText('hud-gear', String(hud.gear));
    this._setHudText('hud-top', String(hud.topSpeed));
    this._setHudText('hud-bestlap', hud.bestLapMs != null ? formatTimeShort(hud.bestLapMs) : '--');
    const speedTop = Math.max(1, this.raceInfo.vehicleView?.stats.topSpeed || 300);
    const pct = clamp(hud.speedKmh / speedTop, 0, 1) * 100;
    if (this._hudCache.speedFill !== pct.toFixed(1)) {
      this._hudCache.speedFill = pct.toFixed(1);
      e['hud-speed-fill'].style.strokeDasharray = `${pct.toFixed(1)} 100`;
    }
    // Speed vignette: fades in above ~55% of top speed (hidden under reduced motion in CSS).
    const speedV = hud.state === 'running' ? clamp((hud.speedKmh / speedTop - 0.55) / 0.45, 0, 1).toFixed(2) : '0';
    if (this._hudCache.speedV !== speedV) { this._hudCache.speedV = speedV; e['hud-inner']?.style.setProperty('--speed-v', speedV); }
    const thr = Math.round(clamp(hud.throttle, 0, 1) * 100);
    const brk = Math.round(clamp(hud.brake, 0, 1) * 100);
    if (this._hudCache.thr !== thr) { this._hudCache.thr = thr; e['hud-throttle'].style.height = `${thr}%`; }
    if (this._hudCache.brk !== brk) { this._hudCache.brk = brk; e['hud-brake'].style.height = `${brk}%`; }

    // Drift panel.
    const showDrift = hud.isMusic || hud.driftScore > 0 || hud.drifting || hud.scoreType === 'drift';
    const driftClass = `drift-panel ${showDrift ? 'visible' : ''} ${hud.drifting ? 'active' : ''}`;
    if (this._hudCache.driftClass !== driftClass) { this._hudCache.driftClass = driftClass; e['hud-drift'].className = driftClass; }
    this._setHudText('hud-drift-score', formatScore(hud.isMusic ? hud.musicScore : hud.driftScore));
    const driftFill = Math.round(clamp(hud.driftTime / 5, 0, 1) * 100);
    if (this._hudCache.driftFill !== driftFill) { this._hudCache.driftFill = driftFill; e['hud-drift-fill'].style.width = `${driftFill}%`; }
    const driftSub = hud.drifting
      ? `COMBO ×${(1 + 0.5 * clamp(hud.driftTime / 5, 0, 1)).toFixed(2)}  //  ANGLE ${Math.round(Math.atan(hud.slip) * 180 / Math.PI)}°`
      : (hud.isMusic ? 'SPEED + DRIFT + CHECKPOINTS + MEASURES' : (hud.scoreType === 'drift' ? 'HANDBRAKE + STEER TO INITIATE' : 'SLIDE TO BUILD SCORE'));
    this._setHudText('hud-drift-sub', driftSub);

    // Wrong way.
    const wrongClass = `hud-wrongway ${hud.wrongWay ? 'show' : ''}`;
    if (this._hudCache.wrong !== wrongClass) { this._hudCache.wrong = wrongClass; e['hud-wrongway'].className = wrongClass; }

    // Countdown / GO.
    let countdownText = '', countdownClass = 'hud-countdown';
    if (hud.state === 'countdown') countdownText = String(hud.countdown);
    else if (hud.goFlash > 0) { countdownText = 'GO'; countdownClass += ' go show'; }
    if (countdownText) countdownClass += ' show';
    if (this._lastCountdownText !== countdownText) {
      this._lastCountdownText = countdownText;
      e['hud-countdown'].textContent = countdownText;
      e['hud-countdown'].className = countdownClass;
      if (countdownText) {
        try {
          e['hud-countdown'].animate(
            [{ transform: 'translate(-50%, -50%) scale(1.55)', opacity: 0 }, { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 }],
            { duration: 300, easing: 'cubic-bezier(.16,.88,.3,1)' }
          );
        } catch { /* Web Animations unavailable */ }
      }
    }

    // Lap times list.
    const timesText = hud.lapTimes.length
      ? hud.lapTimes.slice(-3).map((t, i) => `<div><span>LAP ${hud.lapTimes.length - Math.min(3, hud.lapTimes.length) + i + 1}</span><b>${formatTime(t)}</b></div>`).join('')
      : '';
    if (this._hudCache.lapTimes !== timesText) {
      this._hudCache.lapTimes = timesText;
      e['hud-laptimes'].innerHTML = timesText;
    }

    // Music Rally panel.
    if (hud.isMusic && e['hud-rally']) {
      const bs = hud.beatState;
      const rally = e['hud-rally'];
      if (bs) {
        const sec = bs.section || { name: 'RALLY', accent: '#39c6ff', energy: 0.75 };
        const pulse = Math.pow(1 - clamp(bs.beatPhase, 0, 1), 2.2) * (bs.energy ?? 0.75);
        rally.style.setProperty('--sec-accent', sec.accent || '#39c6ff');
        rally.style.setProperty('--beat', pulse.toFixed(3));
        this._setHudText('hud-rally-mode', `${bs.mode === 'audio' ? 'LIVE AUDIO' : 'BEAT CLOCK'} • ${bs.timeSignature[0]}/${bs.timeSignature[1]}`);
        this._setHudText('hud-rally-section', sec.name || 'RALLY');
        this._setHudText('hud-rally-measure', `MEASURE ${String(Math.max(0, bs.measure) + 1).padStart(2, '0')} / ${String(bs.totalMeasures).padStart(2, '0')}`);
        this._setHudText('hud-rally-score', formatScore(hud.musicScore));
        const left = Math.max(0, Math.ceil(bs.secondsLeft));
        this._setHudText('hud-rally-left', `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`);
        const fill = clamp(bs.seconds / Math.max(0.1, bs.duration), 0, 1) * 100;
        if (this._hudCache.rallyFill !== fill.toFixed(1)) { this._hudCache.rallyFill = fill.toFixed(1); e['hud-rally-fill'].style.width = `${fill.toFixed(1)}%`; }
        const beatsNow = Math.max(1, bs.beatsPerMeasure || this._beatEls.length);
        if (this._beatEls.length !== beatsNow) this._setRallyBeats(beatsNow);
        const activeBeat = ((bs.beatInMeasure % this._beatEls.length) + this._beatEls.length) % this._beatEls.length;
        if (this._hudCache.beat !== activeBeat || this._hudCache.beatEvent !== bs.beatEvent) {
          this._hudCache.beat = activeBeat; this._hudCache.beatEvent = bs.beatEvent;
          this._beatEls.forEach((el, i) => {
            el.classList.toggle('on', i === activeBeat);
            el.classList.toggle('hit', i === activeBeat && bs.beatEvent);
          });
        }
        const warning = bs.mode === 'audio' ? '' : 'AUDIO ASSET MISSING • LIVE BEAT CLOCK ACTIVE';
        this._setHudText('hud-rally-warning', warning);
      } else {
        this._setHudText('hud-rally-mode', hud.musicMode === 'audio' ? 'AUDIO READY' : 'BEAT CLOCK');
        this._setHudText('hud-rally-section', 'STANDBY');
        this._setHudText('hud-rally-measure', `MEASURE 00 / ${String(this.raceInfo.totalMeasures || 0).padStart(2, '0')}`);
        this._setHudText('hud-rally-warning', hud.musicMode === 'audio' ? '' : 'AUDIO ASSET MISSING • LIVE BEAT CLOCK ACTIVE');
        this._setHudText('hud-rally-score', '0');
        this._setHudText('hud-rally-left', formatTime(Math.round((this.raceInfo.rallyDuration || 0) * 1000)).slice(0, 5));
      }
    }

    // Minimap at ~30 fps.
    this._hudFrame = (this._hudFrame + 1) % 2;
    if (this._hudFrame === 0) this._drawMinimap(hud);
  }

  /** Rebuild the Music Rally beat strip for the current time signature (one cell per beat). */
  _setRallyBeats(count) {
    const wrap = this.hudEl?.['hud-rally-beats'];
    if (!wrap) return;
    wrap.innerHTML = Array.from({ length: count }, (_, i) => `<i class="${i === 0 ? 'downbeat' : ''}"></i>`).join('');
    this._beatEls = Array.from(wrap.children);
    this._hudCache.beat = -1;
    this._hudCache.beatEvent = false;
  }

  _drawMinimap(hud) {
    const canvas = this.hudEl?.['hud-map'];
    const geo = this.raceGeo;
    if (!canvas || !geo || !this._mapInfo) return;
    this._setHudText('hud-map-progress', `${Math.round(((hud.progress || 0) * 100 + 100) % 100)}%`);
    const ctx = canvas.getContext('2d');
    const { minX, maxX, minZ, maxZ, w, h, pad } = this._mapInfo;
    const sx = (w - pad * 2) / (maxX - minX || 1), sz = (h - pad * 2) / (maxZ - minZ || 1);
    const scale = Math.min(sx, sz);
    const ox = (w - (maxX - minX) * scale) / 2, oz = (h - (maxZ - minZ) * scale) / 2;
    const X = (x) => ox + (x - minX) * scale;
    const Z = (z) => oz + (z - minZ) * scale;
    ctx.clearRect(0, 0, w, h);

    // Track outline.
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const trace = () => {
      ctx.beginPath();
      for (let i = 0; i <= geo.N; i++) {
        const s = geo.samples[i % geo.N];
        const x = X(s.pos.x), y = Z(s.pos.z);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    trace(); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 9; ctx.stroke();
    trace(); ctx.strokeStyle = 'rgba(225,238,250,.78)'; ctx.lineWidth = 3.2; ctx.stroke();

    // Checkpoints.
    this.raceCheckpoints.forEach((f, i) => {
      const s = geo.samples[Math.round(f * geo.N) % geo.N];
      const x = X(s.pos.x), y = Z(s.pos.z);
      const next = i === hud.cp;
      ctx.beginPath(); ctx.arc(x, y, next ? 4.6 : 2.7, 0, Math.PI * 2);
      ctx.fillStyle = next ? '#5fe8ff' : 'rgba(180,205,225,.55)';
      ctx.fill();
      if (next) { ctx.strokeStyle = 'rgba(95,232,255,.35)'; ctx.lineWidth = 5; ctx.stroke(); }
    });
    // Start line.
    const s0 = geo.samples[0];
    ctx.save(); ctx.translate(X(s0.pos.x), Z(s0.pos.z)); ctx.rotate(-s0.heading);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-1.5, -6, 3, 12); ctx.restore();

    // Ghost.
    const ghost = this.game.race?.ghostMesh;
    if (ghost?.visible) {
      ctx.beginPath(); ctx.arc(X(ghost.position.x), Z(ghost.position.z), 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(88,233,255,.85)'; ctx.fill();
      ctx.strokeStyle = 'rgba(88,233,255,.35)'; ctx.lineWidth = 4; ctx.stroke();
    }
    // Player arrow.
    const car = this.game.race?.physics;
    if (car) {
      const px = X(car.position.x), py = Z(car.position.z);
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      ctx.save(); ctx.translate(px, py);
      ctx.beginPath();
      ctx.moveTo(fx * 9, fz * 9);
      ctx.lineTo(-fz * 5.2 - fx * 4, fx * 5.2 - fz * 4);
      ctx.lineTo(-fz * 2.2 - fx * 2, fx * 2.2 - fz * 2);
      ctx.lineTo(fz * 2.2 - fx * 2, -fx * 2.2 - fz * 2);
      ctx.lineTo(fz * 5.2 - fx * 4, -fx * 5.2 - fz * 4);
      ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#1f9bff'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.restore();
    }
  }

  _hudToast(text, sub = '', kind = '') {
    if (!this.hudActive) return;
    const host = this.hudEl?.['hud-toasts'] || document.getElementById('hud-toasts');
    if (!host) return;
    const div = document.createElement('div');
    div.className = `hud-toast ${kind}`;
    div.innerHTML = `<b>${escapeHTML(text)}</b>${sub ? `<span>${escapeHTML(sub)}</span>` : ''}`;
    host.prepend(div);
    while (host.children.length > 3) host.lastChild.remove();
    setTimeout(() => { div.classList.add('out'); setTimeout(() => div.remove(), 280); }, 2400);
  }

  onCheckpoint(info) {
    this._hudToast(`CHECKPOINT ${String(info.number).padStart(2, '0')} / ${String(info.total).padStart(2, '0')}`, `SPLIT ${formatTime(info.splitMs)}`);
  }

  onLap(info) {
    const best = info.lapTimeMs <= info.bestLapMs ? 'NEW BEST LAP' : `BEST ${formatTimeShort(info.bestLapMs)}`;
    this._hudToast(`LAP ${info.lap} / ${info.total}`, `${formatTime(info.lapTimeMs)}  //  ${best}`, info.lapTimeMs <= info.bestLapMs ? 'good' : '');
  }

  onCollision(info) {
    this._hudToast('CONTACT', `BARRIER HIT ${info.collisions} — CLEAN BONUS LOST`, 'bad');
  }

  /**
   * Feedback bundle for race events (game-feel): impact, go, checkpoint, lap, best.
   * Flashes respect the Impact Flash setting and prefers-reduced-motion; camera shake is
   * handled separately by the camera rig and its Camera Shake setting.
   */
  onFeedback(info) {
    if (!info) return;
    const root = this.hudEl?.['hud-inner'];
    if (!root) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const allowFlash = this.game.save?.data?.settings?.gameplay?.impactFlash !== false && !reduce;
    const flash = this.hudEl?.['hud-flash'];
    if (info.kind === 'impact') {
      clearTimeout(this._impactTimer);
      root.classList.remove('impact');
      void root.offsetWidth;
      root.classList.add('impact');
      this._impactTimer = setTimeout(() => root.classList.remove('impact'), 280);
    }
    if (!allowFlash || !flash || !info.kind) return;
    clearTimeout(this._flashTimer);
    flash.className = 'hud-flash';
    void flash.offsetWidth;
    flash.className = `hud-flash ${info.kind}`;
    this._flashTimer = setTimeout(() => { flash.className = 'hud-flash'; }, 460);
  }

  onReset() {
    this._hudToast('BACK ON TRACK', 'CAR RESET — MOMENTUM LOST');
  }

  onSection(info) {
    if (!this.hudActive) return;
    const el = this.hudEl?.['hud-section'];
    if (!el) return;
    el.style.setProperty('--sec-accent', info.accent || '#39c6ff');
    el.querySelector('b').textContent = info.name || 'RALLY';
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._sectionTimer);
    this._sectionTimer = setTimeout(() => el.classList.remove('show'), 2700);
  }

  // ---------------------------------------------------------------------------------------
  // Pause + results
  // ---------------------------------------------------------------------------------------
  showPause() {
    this.pauseOpen = true;
    // Pause is a real focusable modal: menu navigation must run while the HUD stays visible.
    this._hudBeforePause = this.hudActive;
    this.hudActive = false;
    this.modalRoot.innerHTML = `
      <div class="modal-layer pause-layer open">
        <div class="modal-backdrop"></div>
        <div class="modal pause-modal glass">
          <span class="eyebrow">VANTAGE RACE CLUB // PAUSED</span>
          <h2>RUN PAUSED</h2>
          <p class="pause-sub">${escapeHTML(this.raceInfo?.eventName || 'Time Attack')} — the timer and music are frozen.</p>
          <div class="pause-actions">
            <button class="btn primary" data-focus data-focus-key="pause:resume" data-action="pause-resume" data-help="Return to the race. Timer and music resume together.">RESUME RACE</button>
            <button class="btn secondary" data-focus data-focus-key="pause:restart" data-action="pause-restart" data-help="Restart this event from the countdown.">RESTART RUN</button>
            <button class="btn ghost" data-focus data-focus-key="pause:quit" data-action="pause-quit" data-help="Abandon this run and return to the event menu.">QUIT TO EVENT MENU</button>
          </div>
          <div class="pause-hint"><kbd>ESC</kbd> / <kbd>START</kbd> RESUME &nbsp;•&nbsp; <kbd>◀ ▶ ▲ ▼</kbd> NAVIGATE &nbsp;•&nbsp; <kbd>A</kbd> SELECT</div>
        </div>
      </div>`;
    this._refreshChromeVisibility();
    this.root.classList.add('no-chrome');
    this.focus.refresh('pause:resume');
  }

  hidePause() {
    const restoreHud = !!this._hudBeforePause;
    this.pauseOpen = false;
    this._hudBeforePause = false;
    this.modalRoot.innerHTML = '';
    this.hudActive = restoreHud;
    this._refreshChromeVisibility();
    this.root.classList.toggle('no-chrome', this.hudActive);
  }

  _resultMarkup(s) {
    if (s.failed) {
      return `
        <div class="modal-layer result-layer open">
          <div class="modal-backdrop"></div>
          <div class="modal result-modal failed glass">
            <div class="result-head">
              <span class="eyebrow">RUN INVALID // ${escapeHTML((s.eventName || '').toUpperCase())}</span>
              <h2>RUN FAILED</h2>
              <div class="result-reason">${escapeHTML(s.reason || 'The run did not meet the event conditions.')}</div>
              <p class="result-fail-copy">Precision events are strict: any barrier contact or expired time limit voids the attempt. Nothing was lost. Reset and go again.</p>
            </div>
            <div class="result-actions">
              <button class="btn primary" data-focus data-focus-key="result:retry" data-action="result-retry" data-help="Restart this event immediately.">RETRY EVENT</button>
              <button class="btn secondary" data-focus data-focus-key="result:continue" data-action="result-continue" data-help="Return to the event menu.">BACK TO EVENT MENU</button>
              <button class="btn ghost" data-focus data-focus-key="result:garage" data-action="result-garage" data-help="Open the garage to prepare another vehicle.">GARAGE</button>
              <button class="btn ghost" data-focus data-focus-key="result:menu" data-action="result-menu" data-help="Return to the main menu.">MAIN MENU</button>
            </div>
          </div>
        </div>`;
    }
    const medal = s.medal || 'none';
    const xp = s.xp || { beforeInfo: { level: 1, name: 'New Arrival', progress: 0 }, afterInfo: { level: 1, name: 'New Arrival', progress: 0 }, gain: 0 };
    const promoted = xp.afterInfo.level > xp.beforeInfo.level;
    const scoreType = s.scoreType || 'time';
    const scoreDisp = scoreType === 'time' ? formatTime(s.timeMs) : scoreType === 'topSpeed' ? `${Math.round(s.score)} km/h` : formatScore(s.score);
    const lapRows = (s.lapTimes || []).map((t, i) => `<div><span>LAP ${i + 1}</span><b>${formatTime(t)}</b></div>`).join('');
    const th = s.thresholds || {};
    const tierMedals = th.bronze != null ? `<div class="result-medals"><div>${medalDot('bronze')}<small>BRONZE</small><b>${formatThreshold(th.bronze, s.mode === 'time_attack' ? 'time' : scoreType)}</b></div><div class="${medal === 'silver' || medal === 'gold' ? 'hit' : ''}">${medalDot('silver')}<small>SILVER</small><b>${formatThreshold(th.silver, s.mode === 'time_attack' ? 'time' : scoreType)}</b></div><div class="${medal === 'gold' ? 'hit' : ''}">${medalDot('gold')}<small>GOLD</small><b>${formatThreshold(th.gold, s.mode === 'time_attack' ? 'time' : scoreType)}</b></div></div>` : '';
    const unlocks = this.game.missionManager.getUnlockHints().filter((h) => h.need > 0).slice(0, 2);
    const bestLine = s.isPB ? 'NEW PERSONAL BEST' : `BEST ${s.previousBest != null ? formatThreshold(s.previousBest, scoreType) : '—'}`;
    return `
      <div class="modal-layer result-layer open">
        <div class="modal-backdrop"></div>
        <div class="modal result-modal glass" style="--tier:${medal === 'gold' ? '#ffd66b' : medal === 'silver' ? '#cdd6e2' : medal === 'bronze' ? '#d68a4b' : '#5f7286'}">
          <div class="result-top">
            <div class="result-heading">
              <span class="eyebrow">${s.mode === 'time_attack' ? 'TIME ATTACK COMPLETE' : categoryLabel(s.category).toUpperCase() + ' COMPLETE'} // ${escapeHTML((s.eventName || '').toUpperCase())}</span>
              <h2>${scoreType === 'time' ? 'FINISH' : scoreLabel(scoreType)}</h2>
              <div class="result-time">${scoreDisp}</div>
              <div class="result-subline"><span>${escapeHTML(s.vehicleName)}</span><i></i><span>${classLabel(s.classId).toUpperCase()} CLASS</span><i></i><span>VPI ${s.snapshot?.vpi ?? '—'}</span>${s.isPB ? '<span class="pb-chip">NEW PERSONAL BEST</span>' : `<span class="best-chip">${escapeHTML(bestLine)}</span>`}</div>
            </div>
            <div class="result-medal-wrap">
              <div class="result-medal ${medal}">${medal === 'none' ? 'FINISHED' : medal.toUpperCase()}${medal !== 'none' ? `<small>${th && th[medal] != null ? 'TARGET ' + formatThreshold(th[medal], s.mode === 'time_attack' ? 'time' : scoreType) : 'MEDAL EARNED'}</small>` : '<small>NO MEDAL TARGET REACHED</small>'}</div>
              ${s.leaderboardPosition ? `<div class="lb-pos">LEADERBOARD <b>#${s.leaderboardPosition}</b></div>` : ''}
            </div>
          </div>
          ${tierMedals}
          <div class="result-grid">
            <div class="result-stats">
              <div class="panel-section-title"><span>RUN DATA</span><span>${s.isMusic ? 'MUSIC RALLY' : 'RACE SESSION'}</span></div>
              <div class="rs-row"><span>BEST LAP</span><b>${formatTimeShort(s.bestLapMs)}</b></div>
              ${s.mode === 'mission' && scoreType !== 'time' ? `<div class="rs-row"><span>${scoreLabel(scoreType)}</span><b>${scoreDisp}</b></div>` : ''}
              ${s.topSpeed != null ? `<div class="rs-row"><span>TOP SPEED</span><b>${Math.round(s.topSpeed)} KM/H</b></div>` : ''}
              ${s.avgSpeed != null ? `<div class="rs-row"><span>AVERAGE SPEED</span><b>${Math.round(s.avgSpeed)} KM/H</b></div>` : ''}
              <div class="rs-row"><span>CONTACT</span><b class="${s.clean ? 'good' : 'warn'}">${s.clean ? 'CLEAN RUN — ZERO CONTACT' : `${s.collisions} BARRIER HIT${s.collisions === 1 ? '' : 'S'}`}</b></div>
              ${s.driftScore > 0 ? `<div class="rs-row"><span>DRIFT SCORE</span><b>${formatScore(s.driftScore)}</b></div>` : ''}
              <div class="rs-row"><span>DISTANCE</span><b>${s.distanceKm ?? '—'} KM</b></div>
              ${lapRows ? `<div class="result-laps"><small>LAP TIMES</small>${lapRows}</div>` : ''}
              ${s.isMusic ? `<div class="result-music-note ${s.musicMode === 'audio' ? 'ok' : 'warn'}">${s.musicMode === 'audio' ? 'SUPPLIED SOUNDTRACK PLAYED IN SYNC.' : 'MUSIC RALLY RAN ON THE LIVE BEAT CLOCK — AUDIO ASSET WAS MISSING.'}</div>` : ''}
            </div>
            <div class="result-rewards">
              <div class="panel-section-title"><span>REWARDS</span><span>${s.rank > s.prevRank ? (s.rank === 3 ? 'GOLD REWARD' : s.rank === 2 ? 'SILVER REWARD' : 'BRONZE REWARD') : 'PERSONAL BEST BONUS'}</span></div>
              <div class="reward-big"><div><small>CREDITS EARNED</small><b data-roll="credits" class="${s.credits > 0 ? 'earn' : ''}">+${formatScore(s.credits)}</b></div><div><small>VEHICLE VXP</small><b data-roll="xp" class="${s.xpGain > 0 ? 'earn' : ''}">+${formatScore(s.xpGain)}</b></div></div>
              <div class="xp-level-row"><span>${escapeHTML(s.vehicleName)} — VXP LV ${xp.beforeInfo.level} ${xp.beforeInfo.name.toUpperCase()}</span><span>→ LV ${xp.afterInfo.level} ${xp.afterInfo.name.toUpperCase()}</span></div>
              <div class="xp-bar"><i style="width:${(xp.afterInfo.progress * 100).toFixed(1)}%"></i></div>
              ${promoted ? `<div class="level-up">LEVEL UP — ${xp.afterInfo.name.toUpperCase()}. Check the garage for newly unlocked paint finishes.</div>` : `<small class="xp-next">${xp.afterInfo.nextThreshold ? `${formatScore(xp.afterInfo.toNext)} VXP to level ${xp.afterInfo.level + 1} — ${xp.afterInfo.nextName}.` : 'Maximum vehicle level reached.'}</small>`}
              <div class="reward-notes">
                <p>${s.isMusic ? (s.isPB ? 'A new Music Rally best score was saved.' : 'Your Music Rally best score was kept.') : (s.isPB ? 'A new class best and ghost were saved.' : 'Your class best and ghost were kept.')} ${s.rank > s.prevRank ? 'This run improved your medal tier.' : 'Repeat runs earn diminishing VXP.'}</p>
                ${unlocks.length && s.mode === 'mission' ? `<p class="unlock-note">NEXT UNLOCKS: ${unlocks.map((u) => `${escapeHTML(u.name)} (${Math.min(u.completed, u.need)}/${u.need} missions)`).join(' • ')}</p>` : ''}
              </div>
            </div>
          </div>
          <div class="result-actions">
            <button class="btn primary" data-focus data-focus-key="result:retry" data-action="result-retry" data-help="Restart this event immediately with the same vehicle.">RETRY <span class="btn-arrow">↻</span></button>
            <button class="btn secondary" data-focus data-focus-key="result:continue" data-action="result-continue" data-help="Return to the event browser.">CONTINUE →</button>
            <button class="btn ghost" data-focus data-focus-key="result:garage" data-action="result-garage" data-help="Open the garage to spend rewards or change vehicle.">GARAGE</button>
            <button class="btn ghost" data-focus data-focus-key="result:menu" data-action="result-menu" data-help="Return to the main menu.">MAIN MENU</button>
          </div>
        </div>
      </div>`;
  }

  showResult(summary) {
    this.resultOpen = true;
    this.hudActive = false;
    this.pauseOpen = false;
    this._hudBeforePause = false;
    this.screen = 'race';
    this._touchSteerDrag = null;
    this._touchRoot = null;
    this._unmountReact();
    this.screenRoot.innerHTML = '';
    this.hudRoot.innerHTML = '';
    this.modalRoot.innerHTML = this._resultMarkup(summary);
    this.root.classList.remove('is-hud');
    this._refreshChromeVisibility();
    this.root.classList.add('no-chrome');
    this.focus.refresh('result:retry');
    // Keep the headline (time, medal, vehicle) in view on short screens. The focused
    // Retry button may sit lower in the modal; navigation scrolls to it when needed.
    const modal = this.modalRoot.querySelector('.modal');
    if (modal) modal.scrollTop = 0;
    // Reward counters roll up from zero and tick for each step.
    const creditsEl = this.modalRoot.querySelector('[data-roll="credits"]');
    if (creditsEl && summary.credits > 0) this._rollNumber(creditsEl, 0, summary.credits, { prefix: '+', format: formatScore, duration: 1000 });
    const xpEl = this.modalRoot.querySelector('[data-roll="xp"]');
    if (xpEl && summary.xpGain > 0) this._rollNumber(xpEl, 0, summary.xpGain, { prefix: '+', format: formatScore, duration: 850 });
  }

  hideModals() {
    this.modalRoot.innerHTML = '';
    this.resultOpen = false;
    this.pauseOpen = false;
    this.compareOpen = false;
    this.startOverlayOpen = false;
    this.root.classList.remove('start-open');
    this._hudBeforePause = false;
    this._refreshChromeVisibility();
  }
}

function prettyKey(code) {
  if (!code) return '—';
  const map = { Space: 'SPACE', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL', AltLeft: 'L-ALT', AltRight: 'R-ALT', Enter: 'ENTER', Escape: 'ESC', Tab: 'TAB', Backspace: 'BACKSPACE', CapsLock: 'CAPS', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', NumpadEnter: 'NUM ENTER', NumpadAdd: 'NUM +', NumpadSubtract: 'NUM -', NumpadMultiply: 'NUM *', NumpadDivide: 'NUM /', NumpadDecimal: 'NUM .' };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  return code.toUpperCase();
}
