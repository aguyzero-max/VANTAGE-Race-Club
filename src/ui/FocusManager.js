// Spatial focus navigation for controller, keyboard and mouse.
// Every interactive element is a real button. Focus always moves to the nearest visible
// element in the requested direction and wraps at the edges of a group.

export class FocusManager {
  constructor(ui) {
    this.ui = ui;
    this.current = null;
    this.lastSoundAt = 0;
  }

  _visible(el) {
    if (!el || el.hasAttribute('disabled') || el.dataset.nav === 'false') return false;
    if (el.closest('.hidden')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  }

  _scope() {
    const modals = Array.from(document.querySelectorAll('.modal-layer.open'));
    if (modals.length) return modals[modals.length - 1];
    return document.querySelector('.screen.active');
  }

  focusables() {
    const scope = this._scope();
    if (!scope) return [];
    return Array.from(scope.querySelectorAll('[data-focus]')).filter((el) => this._visible(el));
  }

  keyOf(el) { return el?.dataset?.focusKey || null; }

  /** How many items the focus move will scroll past in the nearest scroll containers. */
  _scrollTicks(el) {
    let ticks = 0;
    let node = el.parentElement;
    while (node && node !== document.body) {
      const cs = window.getComputedStyle(node);
      const r = el.getBoundingClientRect();
      const c = node.getBoundingClientRect();
      // Vertical scroll: lists, panels, the screen itself.
      if (/(auto|scroll)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 2) {
        let dist = 0;
        if (r.bottom > c.bottom) dist = r.bottom - c.bottom;
        else if (r.top < c.top) dist = c.top - r.top;
        if (dist > 4) ticks += Math.min(5, Math.max(1, Math.ceil(dist / Math.max(24, r.height + 6))));
      }
      // Horizontal scroll: tab strips and chip rows.
      if (/(auto|scroll)/.test(cs.overflowX) && node.scrollWidth > node.clientWidth + 2) {
        let dist = 0;
        if (r.right > c.right) dist = r.right - c.right;
        else if (r.left < c.left) dist = c.left - r.left;
        if (dist > 4) ticks += Math.min(3, Math.max(1, Math.ceil(dist / Math.max(24, r.width + 6))));
      }
      node = node.parentElement;
    }
    return Math.min(8, ticks);
  }

  focus(el, { sound = false, scroll = true } = {}) {
    if (!el || el === this.current) return;
    this.current?.classList.remove('focused');
    this.current = el;
    el.classList.add('focused');
    if (sound) {
      const now = performance.now();
      if (now - this.lastSoundAt > 28) { this.ui.game.audio.sfx('move'); this.lastSoundAt = now; }
    }
    if (scroll) {
      // A focus move that scrolls a list to reveal its target plays one short scroll tick per
      // item passed (scrollmoveclick). Pointer hover and programmatic refreshes stay quiet.
      const ticks = sound && !this.ui.loading && !this.ui.transitioning ? this._scrollTicks(el) : 0;
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); } catch { /* ignore */ }
      if (ticks > 0) {
        const audio = this.ui.game.audio;
        for (let i = 0; i < ticks; i++) setTimeout(() => audio.sfx('tick'), 30 + i * 52);
      }
    }
    this.ui.updateHelp(el);
  }

  /** Choose a sensible focus target after a screen or panel re-render. */
  refresh(preferredKey = null) {
    const list = this.focusables();
    if (!list.length) {
      this.current?.classList.remove('focused');
      this.current = null;
      this.ui.updateHelp(null);
      return;
    }
    let el = preferredKey ? list.find((e) => this.keyOf(e) === preferredKey) : null;
    if (!el && this.current) el = list.find((e) => e === this.current) || null;
    if (!el) el = list[0];
    if (this.current && this.current !== el) this.current.classList.remove('focused');
    this.current = el;
    el.classList.add('focused');
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ignore */ }
    this.ui.updateHelp(el);
  }

  captureKey() { return this.keyOf(this.current); }

  move(dir) {
    const list = this.focusables();
    if (!list.length) return;
    if (!this.current || !list.includes(this.current)) {
      this.refresh();
      return;
    }
    const cur = this.current;

    // Sliders, toggles and selectors use left/right to change their value.
    if (cur.dataset.navAdjust && (dir === 'left' || dir === 'right')) {
      this.ui.adjustFocused(cur, dir === 'right' ? 1 : -1);
      return;
    }
    if (cur.dataset.navAdjust && (dir === 'up' || dir === 'down')) {
      // Continue spatial navigation.
    }

    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    const vertical = dir === 'up' || dir === 'down';
    const sign = (dir === 'down' || dir === 'right') ? 1 : -1;

    const candidates = [];
    for (const el of list) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const dx = x - cx, dy = y - cy;
      const primary = vertical ? dy * sign : dx * sign;
      const secondary = vertical ? Math.abs(dx) : Math.abs(dy);
      if (primary <= 3) continue;
      // Prefer elements that overlap on the cross axis.
      const overlap = vertical
        ? (Math.min(cr.right, r.right) - Math.max(cr.left, r.left) > 0)
        : (Math.min(cr.bottom, r.bottom) - Math.max(cr.top, r.top) > 0);
      const score = primary + secondary * (overlap ? 1.25 : 3.2);
      candidates.push({ el, score });
    }

    if (!candidates.length) {
      // Wrap around: choose the element furthest in the opposite direction, closest on the cross axis.
      for (const el of list) {
        if (el === cur) continue;
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const dx = x - cx, dy = y - cy;
        const primary = vertical ? -dy * sign : -dx * sign;
        const secondary = vertical ? Math.abs(dx) : Math.abs(dy);
        if (primary < -2) candidates.push({ el, score: primary + secondary * 2.2 });
      }
    }
    if (!candidates.length) return;
    candidates.sort((a, b) => a.score - b.score);
    this.focus(candidates[0].el, { sound: true });
  }

  activate() {
    if (!this.current) { this.refresh(); return; }
    if (this.current.hasAttribute('disabled')) return;
    this.current.click();
  }
}
