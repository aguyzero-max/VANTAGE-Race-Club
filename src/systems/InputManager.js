// Controller-first input. Menus consume one-shot navigation events; racing reads analog state.
// Standard gamepad mapping: A=0, B=1, X=2, Y=3, LB=4, RB=5, LT=6, RT=7, View=8, Menu=9, D-pad 12-15.

const KEY_NAV = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
};
const KEY_CONFIRM = new Set(['Enter', 'Space', 'NumpadEnter']);
const KEY_BACK = new Set(['Escape', 'Backspace']);
const KEY_TAB_PREV = new Set(['KeyQ', 'BracketLeft']);
const KEY_TAB_NEXT = new Set(['KeyE', 'BracketRight']);

export class InputManager {
  constructor() {
    this.keys = new Set();
    // On-screen touch controls (race only): held state merged into getDrive().
    this.touchCtl = { left: false, right: false, throttle: false, brake: false, handbrake: false, reset: false };
    // Analog touch steering from the steering slider or wheel: -1 full left .. +1 full right, 0 = centred.
    this.touchSteer = 0;
    this.events = [];
    this.phase = 'menu'; // 'menu' | 'pause' | 'race'
    this.connected = false;
    this.gamepadName = '';
    this.gamepadIndex = null;
    this.lastGamepadId = null;
    this.navStick = { x: 0, y: 0, nextTime: 0 };
    this.prevButtons = [];
    this.onPause = null;
    this.onGamepadChange = null;
    this.onAnyInput = null;
    this.deadzone = 0.14;
    this.steerCurve = 1.35;
    this._bound = false;
    this.keyBindings = { throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', handbrake: 'Space', reset: 'KeyR' };
    this.bind();
  }

  bind() {
    if (this._bound) return;
    this._bound = true;
    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.clearTouch(); });
    window.addEventListener('gamepadconnected', (e) => {
      this.connected = true;
      this.gamepadIndex = e.gamepad.index;
      this.gamepadName = e.gamepad.id || 'Controller';
      this.events = [];
      this.prevButtons = [];
      this.onGamepadChange?.(true, this.gamepadName);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.gamepadIndex === null || e.gamepad.index === this.gamepadIndex) {
        const pads = this._pads();
        this.connected = pads.length > 0;
        this.gamepadIndex = this.connected ? pads[0].index : null;
        this.gamepadName = this.connected ? pads[0].id : '';
        this.onGamepadChange?.(this.connected, this.gamepadName);
      }
    });
    window.addEventListener('pointerdown', () => this.onAnyInput?.(), { passive: true });
  }

  _pads() {
    if (!navigator.getGamepads) return [];
    return Array.from(navigator.getGamepads()).filter(Boolean);
  }

  _onKeyDown(e) {
    this.onAnyInput?.();
    // Track held keys in every phase so showroom orbit (Q / E) works outside a race too.
    this.keys.add(e.code);
    if (this.phase === 'race') {
      if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        this.onPause?.();
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (KEY_NAV[e.code]) this.events.push({ type: 'nav', dir: KEY_NAV[e.code], source: 'key' });
    else if (KEY_CONFIRM.has(e.code)) this.events.push({ type: 'confirm', source: 'key' });
    else if (KEY_BACK.has(e.code)) this.events.push({ type: 'back', source: 'key' });
    else if (KEY_TAB_PREV.has(e.code)) this.events.push({ type: 'tab', dir: -1, source: 'key' });
    else if (KEY_TAB_NEXT.has(e.code)) this.events.push({ type: 'tab', dir: 1, source: 'key' });
  }

  setPhase(phase) {
    this.phase = phase;
    this.events = [];
    this.navStick.x = 0; this.navStick.y = 0; this.navStick.nextTime = 0;
    if (phase === 'race') this.keys.clear();
    this.clearTouch();
  }

  /** Set one on-screen touch control. action: left | right | throttle | brake | handbrake | reset. */
  setTouch(action, pressed) {
    if (!(action in this.touchCtl)) return;
    this.touchCtl[action] = !!pressed;
  }

  /** Set analog touch steering from the steering slider or wheel. -1 left .. +1 right, 0 centred. */
  setTouchSteer(value) {
    const v = Number(value);
    this.touchSteer = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  }

  getTouchSteer() { return this.touchSteer; }

  clearTouch() {
    for (const k of Object.keys(this.touchCtl)) this.touchCtl[k] = false;
    this.touchSteer = 0;
  }

  /** Poll gamepads once per frame. Call before consuming menu events. */
  update() {
    const pads = this._pads();
    const pad = this.gamepadIndex !== null ? pads.find((p) => p.index === this.gamepadIndex) : null;
    const anyPad = pad || pads[0] || null;
    if (anyPad) {
      if (!this.connected || this.lastGamepadId !== anyPad.id) {
        this.connected = true;
        this.gamepadIndex = anyPad.index;
        this.gamepadName = anyPad.id || 'Controller';
        this.lastGamepadId = anyPad.id;
        this.onGamepadChange?.(true, this.gamepadName);
      }
    } else if (this.connected) {
      this.connected = false;
      this.gamepadIndex = null;
      this.gamepadName = '';
      this.lastGamepadId = null;
      this.prevButtons = [];
      this.onGamepadChange?.(false, '');
      return;
    }
    if (!anyPad) return;

    const btn = (i) => {
      const b = anyPad.buttons[i];
      return b ? (typeof b === 'object' ? { pressed: !!b.pressed, value: Number(b.value) || 0 } : { pressed: !!b, value: b ? 1 : 0 }) : { pressed: false, value: 0 };
    };

    if (this.phase === 'race') {
      // Pause on Menu/Start press edge. Driving state is read directly via getDrive().
      if (btn(9).pressed && !this.prevButtons[9]) {
        this.onPause?.();
        this.prevButtons = anyPad.buttons.map((b) => !!(b?.pressed ?? b));
        return;
      }
      this.prevButtons = anyPad.buttons.map((b) => !!(b?.pressed ?? b));
      return;
    }

    const now = performance.now();
    const pressed = (i) => btn(i).pressed && !this.prevButtons[i];

    // Face and shoulder buttons are edge-triggered.
    if (pressed(0)) this.events.push({ type: 'confirm', source: 'pad' });
    if (pressed(1)) this.events.push({ type: 'back', source: 'pad' });
    if (pressed(4)) this.events.push({ type: 'tab', dir: -1, source: 'pad' });
    if (pressed(5)) this.events.push({ type: 'tab', dir: 1, source: 'pad' });
    if (pressed(9)) this.events.push({ type: 'back', source: 'pad' });

    // D-pad with key-repeat behaviour.
    const dpad = { up: btn(12).pressed, down: btn(13).pressed, left: btn(14).pressed, right: btn(15).pressed };
    const dirs = [['up', 12], ['down', 13], ['left', 14], ['right', 15]];
    for (const [dir, idx] of dirs) {
      if (pressed(idx)) this.events.push({ type: 'nav', dir, source: 'pad' });
    }

    // Left stick navigation: initial delay, then smooth repeat.
    const ax = anyPad.axes[0] || 0;
    const ay = anyPad.axes[1] || 0;
    const dz = 0.55;
    let sx = Math.abs(ax) > Math.abs(ay) && Math.abs(ax) > dz ? Math.sign(ax) : 0;
    let sy = Math.abs(ay) >= Math.abs(ax) && Math.abs(ay) > dz ? Math.sign(ay) : 0;
    if (sx !== this.navStick.x || sy !== this.navStick.y) {
      this.navStick.x = sx; this.navStick.y = sy;
      if (sx || sy) {
        this.events.push({ type: 'nav', dir: sy < 0 ? 'up' : sy > 0 ? 'down' : sx < 0 ? 'left' : 'right', source: 'pad' });
        this.navStick.nextTime = now + 380;
      }
    } else if (sx || sy) {
      if (now >= this.navStick.nextTime) {
        this.events.push({ type: 'nav', dir: sy < 0 ? 'up' : sy > 0 ? 'down' : sx < 0 ? 'left' : 'right', source: 'pad' });
        this.navStick.nextTime = now + 125;
      }
    }

    this.prevButtons = anyPad.buttons.map((b) => !!(b?.pressed ?? b));
  }

  consumeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  pushTestEvent(event) { this.events.push(event); }

  _activePad() {
    if (!navigator.getGamepads) return null;
    const pads = Array.from(navigator.getGamepads()).filter(Boolean);
    if (!pads.length) return null;
    return this.gamepadIndex !== null ? (pads.find((p) => p.index === this.gamepadIndex) || pads[0]) : pads[0];
  }

  _padButton(pad, i) {
    const b = pad?.buttons?.[i];
    if (!b) return 0;
    if (typeof b === 'object') return b.value ?? (b.pressed ? 1 : 0);
    return b ? 1 : 0;
  }

  _keyFor(action, kb) {
    return this.keys.has(kb[action]);
  }

  /** Apply keyboard bindings from saved settings. */
  setKeyBindings(bindings = {}) {
    this.keyBindings = { ...this.keyBindings, ...bindings };
  }

  /** Apply analog stick tuning from saved settings. */
  setDriveOptions({ deadzone, steerCurve } = {}) {
    if (Number.isFinite(Number(deadzone))) this.deadzone = Math.max(0, Math.min(0.4, Number(deadzone)));
    if (Number.isFinite(Number(steerCurve))) this.steerCurve = Math.max(1, Math.min(2, Number(steerCurve)));
  }

  /** Continuous driving input, combining keyboard and controller. */
  getDrive() {
    const kb = this.keyBindings;
    const pad = this._activePad();
    const deadzone = this.deadzone;
    const curve = this.steerCurve;
    const touch = this.touchCtl;
    // Steering request: +1 is screen right (a right turn). The analog touch slider / wheel is used
    // when it is off centre; the ◀ ▶ buttons and keys are digital.
    const digital = (this.keys.has(kb.right) || this.keys.has('ArrowRight') || touch.right ? 1 : 0) - (this.keys.has(kb.left) || this.keys.has('ArrowLeft') || touch.left ? 1 : 0);
    let steer = this.touchSteer !== 0 ? this.touchSteer : Math.sign(digital);
    let throttle = (this.keys.has(kb.throttle) || this.keys.has('ArrowUp') || touch.throttle) ? 1 : 0;
    let brake = (this.keys.has(kb.brake) || this.keys.has('ArrowDown') || touch.brake) ? 1 : 0;
    let handbrake = this.keys.has(kb.handbrake) || touch.handbrake;
    let reset = this.keys.has(kb.reset) || touch.reset;
    let padSteer = 0;
    if (pad) {
      const ax = pad.axes[0] || 0;
      const ad = Math.abs(ax);
      if (ad > deadzone) {
        const scaled = (ad - deadzone) / (1 - deadzone);
        padSteer = Math.sign(ax) * Math.pow(scaled, curve);
      }
      throttle += this._padButton(pad, 7);
      brake += this._padButton(pad, 6);
      handbrake = handbrake || this._padButton(pad, 0) > 0.5;
      reset = reset || this._padButton(pad, 3) > 0.5;
    }
    steer = Math.max(-1, Math.min(1, steer + padSteer));
    return {
      throttle: Math.min(1, throttle), brake: Math.min(1, brake),
      // Vehicle physics turns left for positive steer (positive yaw), so negate the request.
      steer: -steer,
      handbrake, reset,
      usingPad: !!pad && (Math.abs(pad.axes[0] || 0) > deadzone || throttle > 0 || brake > 0)
    };
  }

  /** Orbit input for the showroom (Q/E on keyboard, LT/RT on controller). */
  getOrbitInput() {
    let value = 0;
    if (this.keys.has('KeyQ') || this.keys.has('BracketLeft')) value -= 1;
    if (this.keys.has('KeyE') || this.keys.has('BracketRight')) value += 1;
    const pad = this._activePad();
    if (pad) value += this._padButton(pad, 7) - this._padButton(pad, 6);
    return Math.max(-1, Math.min(1, value));
  }

  /** Trigger rumble if the controller and browser support it. */
  rumble(strength = 0.4, duration = 80) {
    const pad = this._activePad();
    const actuator = pad?.vibrationActuator;
    if (!actuator?.playEffect) return;
    try {
      actuator.playEffect('dual-rumble', {
        startDelay: 0, duration, weakMagnitude: Math.max(0, Math.min(1, strength * 0.6)),
        strongMagnitude: Math.max(0, Math.min(1, strength))
      });
    } catch { /* not supported */ }
  }
}
