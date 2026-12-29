// Title (boot) screen and main menu, rendered with React and animated with Motion (motion/react).
// The DOM keeps the original class names, data-focus keys and data-action hooks, so the
// FocusManager, the delegated click handler and the stylesheet work without changes.
// Motion values drive the hover / focus / press response of the car-paint finish, so pointer
// movement never re-renders the menu tree.
import { memo, useEffect, useLayoutEffect, useState } from 'react';
import {
  motion, MotionConfig, useMotionValue, useReducedMotion, useSpring, useTransform
} from 'motion/react';

export const MENU_ITEMS = [
  { key: 'play', label: 'PLAY', sub: 'Event browser', help: 'Open the mission browser and choose your next challenge.' },
  { key: 'garage', label: 'GARAGE', sub: 'Cars, VPI, VXP, upgrades', help: 'Inspect, select, paint and upgrade your vehicles.' },
  { key: 'timeattack', label: 'TIME ATTACK', sub: 'Chase the clock', help: 'Set a class record with live ghost comparison.' },
  { key: 'musicrally', label: 'MUSIC RALLY', sub: 'Race the rhythm', help: 'Music-driven missions. TabloidJargonPress // 133 BPM.' },
  { key: 'records', label: 'RECORDS', sub: 'Bests, medals, leaderboards', help: 'Review personal bests, medals, garage progress and local leaderboards.' },
  { key: 'settings', label: 'SETTINGS', sub: 'Graphics, audio, gameplay, controls', help: 'Tune graphics, audio, driving feel and controls.' },
  { key: 'credits', label: 'CREDITS', sub: 'About this production', help: 'Read about the game, technology and asset status.' }
];

// ---------------------------------------------------------------------------------------------
// Motion vocabulary. All interactive elements use springs; non-spatial fade-only variants are
// used when the player prefers reduced motion.
// ---------------------------------------------------------------------------------------------
const SPRING_ITEM = { type: 'spring', stiffness: 280, damping: 27, mass: 0.75 };
const SPRING_TAP = { type: 'spring', stiffness: 520, damping: 36, mass: 0.5 };
const SPRING_ENTER = { type: 'spring', stiffness: 215, damping: 25, mass: 0.85 };
const SPRING_TITLE = { type: 'spring', stiffness: 170, damping: 24, mass: 0.9 };
const SPRING_PAINT = { stiffness: 220, damping: 24, mass: 0.6 };
const COLOR_TWEEN = { duration: 0.2, ease: 'easeOut' };

const STAGGER_HERO = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };
const STAGGER_LIST = { hidden: {}, show: { transition: { staggerChildren: 0.055, delayChildren: 0.02 } } };
const STAGGER_BOOT = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.03 } } };
const STAGGER_NONE = { hidden: {}, show: { transition: { staggerChildren: 0, delayChildren: 0 } } };

const RISE_EYEBROW = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: SPRING_ENTER } };
const RISE_TITLE = { hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: SPRING_TITLE } };
const RISE_COPY = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 230, damping: 25, mass: 0.8 } } };
const RISE_ITEM = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: SPRING_ENTER } };
const FADE_ONLY = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.2, ease: 'easeOut' } } };

// ---------------------------------------------------------------------------------------------
// Car-paint finish for the bright blue buttons: a small fixed set of specular flakes along the
// bottom edge plus one soft shine that travels across the surface. Both are plain transform /
// opacity animations under the label, so the text always stays sharp and readable.
// ---------------------------------------------------------------------------------------------
const FLAKE_SHAPES = [
  'polygon(50% 0%, 92% 32%, 70% 100%, 12% 78%, 4% 26%)',
  'polygon(38% 0%, 100% 42%, 76% 92%, 18% 100%, 0% 40%)',
  'polygon(62% 2%, 100% 68%, 48% 100%, 0% 62%, 18% 12%)'
];

// x / y are % of the button (y measured from the bottom edge). The spacing, size, angle and
// twinkle rhythm are deliberately uneven so the flecks read as embedded metallic flake.
const PAINT_FLAKES = [
  { x: '5.2%', y: '17%', s: 2.6, r: 28, o: 0.78, d: 3.6, gap: 2.2, delay: 0.2, shape: 0 },
  { x: '10.6%', y: '34%', s: 1.7, r: -38, o: 0.55, d: 4.6, gap: 3.4, delay: 1.1, shape: 1 },
  { x: '17.9%', y: '14%', s: 2.1, r: 65, o: 0.66, d: 3.1, gap: 2.8, delay: 2.0, shape: 2 },
  { x: '28.3%', y: '29%', s: 1.5, r: -15, o: 0.5, d: 5.1, gap: 1.6, delay: 0.6, shape: 1 },
  { x: '44.8%', y: '12%', s: 2.3, r: 44, o: 0.62, d: 4.2, gap: 3.1, delay: 1.6, shape: 0 },
  { x: '58.6%', y: '26%', s: 1.8, r: -52, o: 0.56, d: 3.7, gap: 2.5, delay: 2.6, shape: 2 },
  { x: '71.2%', y: '15%', s: 2.5, r: 18, o: 0.72, d: 4.4, gap: 1.9, delay: 0.9, shape: 0 },
  { x: '82.7%', y: '31%', s: 1.6, r: 72, o: 0.52, d: 5.4, gap: 2.3, delay: 3.1, shape: 1 },
  { x: '93.4%', y: '13%', s: 2.0, r: -24, o: 0.68, d: 3.4, gap: 3.6, delay: 1.9, shape: 2 }
];

/**
 * `activity` is a MotionValue: 0 = idle, 1 = hover / focus, 1.6 = pressed.
 * The paint glow, the flake brightness and the shine opacity follow it through a soft spring.
 */
function PaintFinish({ activity, reduced }) {
  const smooth = useSpring(activity, SPRING_PAINT);
  const drive = reduced ? activity : smooth;
  const shineOpacity = useTransform(drive, [0, 1, 1.6], [0.55, 1, 1.5], { clamp: true });
  const glowOpacity = useTransform(drive, [0, 1, 1.6], [0, 0.5, 0.9], { clamp: true });
  const flakeLight = useTransform(drive, [0, 1, 1.6], [0.55, 1, 1.2], { clamp: true });
  return (
    <span className="paint-layer" aria-hidden="true">
      <motion.span className="paint-glow" style={{ opacity: glowOpacity }} />
      <span className="paint-flakes">
        {PAINT_FLAKES.map((f, i) => (
          <motion.span key={i} className="flake" style={{ left: f.x, bottom: f.y, width: f.s, height: f.s, opacity: flakeLight }}>
            <motion.i
              style={{ clipPath: FLAKE_SHAPES[f.shape] }}
              initial={false}
              animate={reduced
                ? { rotate: f.r, opacity: f.o, scale: 1 }
                : { rotate: f.r, opacity: [f.o * 0.6, f.o, f.o * 0.72, f.o * 0.94, f.o * 0.6], scale: [0.9, 1.16, 0.96, 1.08, 0.9] }}
              transition={reduced ? { duration: 0 } : { duration: f.d, delay: f.delay, repeat: Infinity, repeatDelay: f.gap, ease: 'easeInOut' }}
            />
          </motion.span>
        ))}
      </span>
      <motion.span
        className="paint-shine"
        style={{ opacity: shineOpacity }}
        initial={false}
        animate={reduced ? { x: '-100%' } : { x: ['-180%', '380%'] }}
        transition={reduced ? { duration: 0 } : { duration: 1.9, delay: 1.1, repeat: Infinity, repeatDelay: 3.6, ease: 'easeInOut' }}
      />
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// Main-menu row. Play is the bright blue primary action with the car-paint finish; the other
// rows stay dark glass. Focus, hover and press all move through springs.
// ---------------------------------------------------------------------------------------------
const MenuItem = memo(function MenuItem({ item, index, focused, reduced }) {
  const primary = item.key === 'play';
  const activity = useMotionValue(0);
  useEffect(() => { activity.set(focused ? 1 : 0); }, [focused, activity]);

  const numColor = primary ? (focused ? '#ffffff' : 'rgba(255,255,255,0.78)') : (focused ? '#45e8ff' : '#6e8398');
  const labelColor = primary ? '#ffffff' : (focused ? '#ffffff' : '#dbe7f2');
  const subColor = primary ? (focused ? '#ffffff' : 'rgba(255,255,255,0.82)') : (focused ? '#cfe1f2' : '#788ea4');
  const arrowColor = primary ? '#ffffff' : (focused ? '#45e8ff' : '#87a0b8');
  const colorT = reduced ? { duration: 0 } : COLOR_TWEEN;

  return (
    <motion.div variants={reduced ? FADE_ONLY : RISE_ITEM}>
      <motion.button
        type="button"
        className={`menu-item${primary ? ' primary paint-host' : ''}`}
        data-focus=""
        data-focus-key={`main:${item.key}`}
        data-action="menu"
        data-menu={item.key}
        data-help={item.help}
        initial={false}
        animate={reduced ? { x: 0 } : { x: focused ? 14 : 0, transition: SPRING_ITEM }}
        whileHover={reduced ? undefined : { scale: primary ? 1.022 : 1.016, transition: SPRING_ITEM }}
        whileTap={reduced ? undefined : { scale: 0.982, transition: SPRING_TAP }}
        onHoverStart={() => activity.set(1)}
        onHoverEnd={() => activity.set(focused ? 1 : 0)}
        onTapStart={() => activity.set(1.6)}
        onTap={() => activity.set(focused ? 1 : 0)}
        onTapCancel={() => activity.set(focused ? 1 : 0)}
      >
        {primary
          ? <PaintFinish activity={activity} reduced={reduced} />
          : (
            <motion.span
              className="mi-tint"
              aria-hidden="true"
              initial={false}
              animate={{ opacity: focused ? 1 : 0 }}
              transition={{ duration: reduced ? 0 : 0.22, ease: 'easeOut' }}
            />
          )}
        <motion.span className="menu-num" initial={false} animate={{ color: numColor }} transition={colorT}>
          {String(index + 1).padStart(2, '0')}
        </motion.span>
        <motion.span className="menu-label" initial={false} animate={{ color: labelColor }} transition={colorT}>
          {item.label}
        </motion.span>
        <motion.span className="menu-sub" initial={false} animate={{ color: subColor }} transition={colorT}>
          {item.sub}
        </motion.span>
        <motion.span
          className="menu-arrow"
          aria-hidden="true"
          initial={false}
          animate={reduced
            ? { x: 0, opacity: focused ? 1 : (primary ? 0.86 : 0.5), color: arrowColor }
            : { x: focused ? (primary ? 3 : 5) : 0, opacity: focused ? 1 : (primary ? 0.86 : 0.5), color: arrowColor }}
          transition={reduced ? { duration: 0 } : { x: SPRING_ITEM, opacity: SPRING_ITEM, color: COLOR_TWEEN }}
        >
          →
        </motion.span>
      </motion.button>
    </motion.div>
  );
});

function FeatureCard({ view, reduced }) {
  return (
    <motion.aside
      className="main-feature glass"
      style={{ '--tier': view.tier.color }}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0.2, ease: 'easeOut' } : { type: 'spring', stiffness: 190, damping: 26, mass: 0.9, delay: 0.42 }}
    >
      <div className="mf-head"><span className="eyebrow">CURRENT MACHINE</span><span className="mf-licence">LICENCE LV {view.licenceLevel}</span></div>
      <div className="mf-name">{view.name}</div>
      <div className="mf-row">
        <span>{view.className.toUpperCase()} CLASS</span>
        <span className="tier-badge" style={{ '--tier': view.tier.color }}>{view.tier.id}</span>
        <b>VPI {view.vpi}</b>
      </div>
      <div className="mf-bar">
        <motion.i
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          style={{ width: `${view.xpProgress * 100}%`, transformOrigin: 'left center' }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 22, mass: 0.9, delay: 0.62 }}
        />
      </div>
      <div className="mf-foot"><span>VXP LV {view.xpLevel} — {view.xpName.toUpperCase()}</span><span>{view.credits} CR</span></div>
      <div className="mf-next">{view.nextText}</div>
    </motion.aside>
  );
}

/**
 * Main menu screen. `view` holds the pre-formatted current-machine data, `focusListen`
 * registers the callback that FocusManager triggers through updateHelp().
 */
function RootMenu({ view, focusListen }) {
  const reduced = !!useReducedMotion();
  const [focusKey, setFocusKey] = useState('main:play');
  useLayoutEffect(() => focusListen((key) => setFocusKey((prev) => (prev === key ? prev : key))), [focusListen]);

  return (
    <MotionConfig reducedMotion="user">
      <section className="screen main-screen react-screen active">
        <motion.div
          className="main-hero"
          variants={reduced ? STAGGER_NONE : STAGGER_HERO}
          initial="hidden"
          animate="show"
        >
          <motion.div className="eyebrow" variants={reduced ? FADE_ONLY : RISE_EYEBROW}>VANTAGE MOTORSPORT  //  SEASON 01</motion.div>
          <motion.h1 className="hero-title" variants={reduced ? FADE_ONLY : RISE_TITLE}>
            <span className="title-thin">VANTAGE</span>
            <span className="title-bold">RACE CLUB</span>
          </motion.h1>
          <motion.p className="hero-copy" variants={reduced ? FADE_ONLY : RISE_COPY}>Drive the line. Own the clock.</motion.p>
          <motion.nav className="menu-list" aria-label="Main menu" variants={reduced ? STAGGER_NONE : STAGGER_LIST}>
            {MENU_ITEMS.map((it, i) => (
              <MenuItem key={it.key} item={it} index={i} focused={focusKey === `main:${it.key}`} reduced={reduced} />
            ))}
          </motion.nav>
        </motion.div>
        <FeatureCard view={view} reduced={reduced} />
      </section>
    </MotionConfig>
  );
}

// ---------------------------------------------------------------------------------------------
// Race select: part of the main menu (no room transition). Every mission type is a massive
// button with a mini track preview; the live 3D race preview stays in the middle; the right
// panel lists the events inside the highlighted type. Choosing a type opens the event section.
// ---------------------------------------------------------------------------------------------
function TrackMini({ mini, className = '' }) {
  if (!mini) return null;
  return (
    <svg className={`track-mini ${className}`} viewBox="0 0 120 64" aria-hidden="true">
      <path d={mini.d} />
      <circle cx={mini.start[0].toFixed(1)} cy={mini.start[1].toFixed(1)} r="2.4" />
    </svg>
  );
}

const TypeTile = memo(function TypeTile({ cat, focused, reduced }) {
  const allLocked = cat.locked === cat.count;
  const status = allLocked ? 'LOCKED' : `${cat.ready} READY`;
  return (
    <motion.button
      type="button"
      className="rs-type"
      style={{ '--accent': cat.accent }}
      data-focus=""
      data-focus-key={`mtype:${cat.id}`}
      data-action="mission-type"
      data-cat={cat.id}
      data-help={`${cat.label} — ${cat.count} event${cat.count === 1 ? '' : 's'}. ${cat.description} ${cat.ready} of ${cat.count} ready for your car. Press A or click to open its events.`}
      variants={reduced ? FADE_ONLY : RISE_ITEM}
      whileHover={reduced ? undefined : { scale: 1.012, transition: SPRING_ITEM }}
      whileTap={reduced ? undefined : { scale: 0.986, transition: SPRING_TAP }}
    >
      <motion.span
        className="rs-tint"
        aria-hidden="true"
        initial={false}
        animate={{ opacity: focused ? 1 : 0 }}
        transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
      />
      <span className="rs-type-top">
        <span className={`cat-badge cat-${cat.id}`}>{cat.short}</span>
        <span className="rs-count">{cat.count} EVENT{cat.count === 1 ? '' : 'S'}</span>
        <span className="rs-state">{status}</span>
      </span>
      <span className="rs-type-name">{cat.label}</span>
      <span className="rs-type-desc">{cat.description}</span>
      <span className="rs-type-foot">
        <TrackMini mini={cat.preview.mini} />
        <span className="rs-type-track"><b>{cat.preview.trackName}</b><small>{cat.preview.laps} LAP{cat.preview.laps === 1 ? '' : 'S'} • {cat.preview.lengthM} m</small></span>
        <motion.span
          className="rs-type-arrow"
          aria-hidden="true"
          initial={false}
          animate={reduced ? { x: 0 } : { x: focused ? 4 : 0, transition: SPRING_ITEM }}
        >
          →
        </motion.span>
      </span>
    </motion.button>
  );
});

function RaceSelect({ raceSelect, typeFocusListen }) {
  const reduced = !!useReducedMotion();
  const { categories, highlighted: initial, vehicleName, eventsDone, eventsTotal, medals, touch } = raceSelect;
  const [highlighted, setHighlighted] = useState(initial);
  useLayoutEffect(() => typeFocusListen((cat) => setHighlighted((prev) => (prev === cat ? prev : cat))), [typeFocusListen]);
  const current = categories.find((c) => c.id === highlighted) || categories[0];

  return (
    <MotionConfig reducedMotion="user">
      <section className="screen main-screen race-select-screen react-screen active">
        <motion.div
          className="screen-head compact rs-head"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0.2, ease: 'easeOut' } : { type: 'spring', stiffness: 220, damping: 25, mass: 0.8 }}
        >
          <div><span className="eyebrow">VANTAGE RACE CLUB  //  RACE SELECT</span><h2>CHOOSE YOUR RACE</h2></div>
          <div className="rs-head-side">
            <div className="head-stats">
              <div><small>EVENTS DONE</small><b>{eventsDone} <span>/ {eventsTotal}</span></b></div>
              <div><small>GOLD</small><b>{medals.gold}</b></div>
              <div><small>SILVER</small><b>{medals.silver}</b></div>
              <div><small>BRONZE</small><b>{medals.bronze}</b></div>
            </div>
            <button
              type="button"
              className="tab-chip back-chip rs-back"
              data-focus=""
              data-focus-key="mtype:back"
              data-action="go-main"
              data-help="Return to the main menu."
            >
              ← MAIN MENU
            </button>
          </div>
        </motion.div>
        <div className="rs-layout">
          <motion.div
            className="rs-types"
            role="group"
            aria-label="Mission types"
            variants={reduced ? STAGGER_NONE : STAGGER_LIST}
            initial="hidden"
            animate="show"
          >
            {categories.map((c) => (
              <TypeTile key={c.id} cat={c} focused={highlighted === c.id} reduced={reduced} />
            ))}
          </motion.div>
          <motion.div
            className="preview-window rs-preview"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0.2, ease: 'easeOut' } : { type: 'spring', stiffness: 200, damping: 26, mass: 0.85, delay: 0.18 }}
          >
            <div className="preview-tag"><span className="live-dot" />LIVE 3D RACE PREVIEW</div>
            <motion.div
              key={current.id}
              className="track-hud glass"
              style={{ '--accent': current.accent }}
              initial={reduced ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={reduced ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' }}
            >
              <TrackMini mini={current.preview.mini} />
              <div>
                <span className="eyebrow">{current.preview.subtitle}</span>
                <b>{current.preview.trackName}</b>
                <small>{current.preview.lengthM} m • {current.preview.atmosphere}</small>
              </div>
            </motion.div>
          </motion.div>
          <motion.aside
            className="rs-info glass"
            style={{ '--accent': current.accent }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0.2, ease: 'easeOut' } : { type: 'spring', stiffness: 190, damping: 26, mass: 0.9, delay: 0.22 }}
          >
            <motion.div
              key={current.id}
              className="rs-info-body"
              initial={reduced ? { opacity: 1 } : { opacity: 0.3, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduced ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <div className="rs-info-head"><span className="eyebrow">MISSION TYPE</span><span className={`cat-badge cat-${current.id}`}>{current.short}</span></div>
              <h3 className="rs-info-name">{current.label}</h3>
              <p className="rs-info-desc">{current.description}</p>
              <div className="rs-info-facts">
                <div><small>EVENTS</small><b>{current.count}</b></div>
                <div><small>READY FOR {vehicleName.toUpperCase()}</small><b>{current.ready} / {current.count}</b></div>
                <div><small>COMPLETED</small><b>{current.done} / {current.count}</b></div>
                <div><small>TRACKS</small><b title={current.tracksLine}>{current.tracksLine}</b></div>
              </div>
              <div className="rs-events">
                <div className="panel-section-title"><span>EVENTS IN THIS TYPE</span><span>SELECT THIS TYPE TO OPEN</span></div>
                {current.events.map((ev) => (
                  <div className="rs-event-row" key={ev.id} style={{ '--accent': ev.accent }}>
                    <span className={`medal-dot ${ev.medalId || 'none'}`} />
                    <span className="rs-event-name">{ev.name}</span>
                    <span className="rs-event-track">{ev.track}</span>
                    {ev.locked
                      ? <span className="lock-chip">LOCKED</span>
                      : ev.medalLabel
                        ? <span className="done-chip">{ev.medalLabel}</span>
                        : ev.eligible
                          ? <span className="rs-chip ready">READY</span>
                          : <span className="rs-chip car">WRONG CAR</span>}
                  </div>
                ))}
              </div>
              <div className="rs-info-hint">
                {touch
                  ? <span>TAP A TYPE TO OPEN ITS EVENTS</span>
                  : <><kbd>A</kbd><span>OPEN EVENTS</span><span className="sep" /><kbd>B</kbd><span>BACK</span></>}
              </div>
            </motion.div>
          </motion.aside>
        </div>
      </section>
    </MotionConfig>
  );
}

/** Main menu screen switcher: root menu or the in-menu race select. */
export function MainMenu(props) {
  if (props.raceSelect) return <RaceSelect raceSelect={props.raceSelect} typeFocusListen={props.typeFocusListen} />;
  return <RootMenu view={props.view} focusListen={props.focusListen} />;
}

/**
 * Title screen shown behind the opening splash. The content settles in when Game calls
 * revealBoot() (through `revealListen`); the ENTER button carries the same car-paint finish
 * as the Play button.
 */
export function BootScreen({ touchUI, viewName, autoReveal, revealListen }) {
  const reduced = !!useReducedMotion();
  const [revealed, setRevealed] = useState(!!autoReveal);
  const activity = useMotionValue(0);
  useLayoutEffect(() => revealListen(() => setRevealed(true)), [revealListen]);

  return (
    <MotionConfig reducedMotion="user">
      <section className="screen boot-screen react-screen active">
        <div className="boot-veil" />
        <motion.div
          className="boot-content"
          variants={reduced ? STAGGER_NONE : STAGGER_BOOT}
          initial="hidden"
          animate={revealed ? 'show' : 'hidden'}
        >
          <motion.div className="eyebrow" variants={reduced ? FADE_ONLY : RISE_EYEBROW}>VANTAGE MOTORSPORT  //  SEASON 01</motion.div>
          <motion.h1 className="boot-title" variants={reduced ? FADE_ONLY : RISE_TITLE}>
            <span>VANTAGE</span><strong>RACE CLUB</strong>
          </motion.h1>
          <motion.p className="boot-tagline" variants={reduced ? FADE_ONLY : RISE_COPY}>Drive the line. Own the clock.</motion.p>
          <motion.div className="boot-pillars" variants={reduced ? FADE_ONLY : RISE_ITEM}>
            <span>TIME ATTACK</span><span>MUSIC RALLY</span><span>VPI + VXP</span><span>7 VEHICLE CLASSES</span>
          </motion.div>
          <motion.button
            type="button"
            className="btn primary boot-enter paint-host"
            variants={reduced ? FADE_ONLY : RISE_ITEM}
            data-focus=""
            data-focus-key="boot:enter"
            data-action="enter"
            data-help="Enter the club. Audio starts after this press."
            whileHover={reduced ? undefined : { scale: 1.02, transition: SPRING_ITEM }}
            whileTap={reduced ? undefined : { scale: 0.984, transition: SPRING_TAP }}
            onHoverStart={() => activity.set(1)}
            onHoverEnd={() => activity.set(0)}
            onTapStart={() => activity.set(1.6)}
            onTap={() => activity.set(0)}
            onTapCancel={() => activity.set(0)}
          >
            <PaintFinish activity={activity} reduced={reduced} />
            <span>{touchUI ? 'TAP TO ENTER' : 'PRESS ENTER'}</span>
            <small>{touchUI ? 'or press ENTER / controller A' : 'or controller A'}</small>
          </motion.button>
          <motion.div className="boot-note" variants={reduced ? FADE_ONLY : RISE_ITEM}>
            <span className="pad-dot" />{' '}
            {viewName ? `${viewName} is waiting in the showroom` : 'Showroom ready'}{'  //  '}
            {touchUI ? 'Touch, keys or controller' : 'Controller-first'}
          </motion.div>
        </motion.div>
      </section>
    </MotionConfig>
  );
}
