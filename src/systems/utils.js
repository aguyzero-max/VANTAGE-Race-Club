export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

export function wrapIndex(i, n) { return ((i % n) + n) % n; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Race time format: mm:ss.mmm */
export function formatTime(ms, fallback = '--:--.---') {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return fallback;
  const safe = Math.max(0, Math.round(Number(ms)));
  const m = Math.floor(safe / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const r = safe % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

/** Short race-time format used inside tables. */
export function formatTimeShort(ms, fallback = '—') {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return fallback;
  return formatTime(ms).replace(/^0/, '');
}

export function formatScore(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US');
}

export function formatNumber(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US');
}

export function formatThreshold(value, scoreType) {
  if (scoreType === 'time') return formatTime(value);
  if (scoreType === 'topSpeed') return `${value} km/h`;
  return formatScore(value);
}

export function formatDelta(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '';
  const s = ms / 1000;
  return `${s >= 0 ? '+' : '−'}${Math.abs(s).toFixed(2)}`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso)).toUpperCase();
  } catch { return '—'; }
}

export function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/** Small deterministic random helper for repeatable scenery. */
export function seededRandom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s += 0x6D2B79F5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

export function tierGradient(tier) {
  return `linear-gradient(100deg, ${tier.color}, #ffffff 55%, ${tier.color})`;
}
