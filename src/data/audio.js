// Audio manifest and room music map.
//
// Every file listed here is fetched and decoded once at boot, before any menu, race or
// Music Rally music is allowed to start. Menu playback is gapless because the decoded
// buffers are scheduled back to back on the Web Audio clock.
//
// Supplied menu tracks live in public/audio/menu/:
//   titleintro.ogg         loops on the title screen (11.87 s)
//   introtransistion.ogg   first main-menu visit, straight after the last titleintro pass (5.94 s)
//   titlemain.ogg          straight after the transition, then loops (189.65 s)
//
// To add music for a room:
//   1. Put the file under public/audio/rooms/.
//   2. Set `file` for that room below (for example 'audio/rooms/garage.ogg').
//   Until then the procedural track for `proc` plays in that room.
//
// To add a Music Rally song, add it to music.js and a mission to missions.js.
//
// Supplied sound effects live in public/sfx/. `gain` balances the recorded loudness of each
// file against the others; `tick` (scrollmoveclick.wav) is the scrolling / rolling-number
// click and is triggered by scrolling lists and counting numbers in UIManager and FocusManager.
// Any name without a file keeps its built-in synthesised sound (countdown, go, checkpoint,
// collision and beat are not supplied and stay synthesised).

export const MENU_MUSIC = {
  titleIntro: {
    id: 'menu.titleintro',
    urls: ['audio/menu/titleintro.ogg']
  },
  introTransition: {
    id: 'menu.introtransition',
    // Keep the supplied file name first; accept the corrected spelling as a fallback.
    urls: ['audio/menu/introtransistion.ogg', 'audio/menu/introtransition.ogg']
  },
  titleMain: {
    id: 'menu.titlemain',
    urls: ['audio/menu/titlemain.ogg']
  }
};

// file: null means no supplied track yet, so the procedural track for `proc` plays.
export const ROOM_MUSIC = {
  main:       { label: 'Main Menu',      file: null, proc: 'menu' },
  missions:   { label: 'Event Browser',  file: null, proc: 'menu' },
  timeattack: { label: 'Time Attack',    file: null, proc: 'menu' },
  garage:     { label: 'Garage',         file: null, proc: 'menu' },
  records:    { label: 'Records',        file: null, proc: 'menu' },
  settings:   { label: 'Settings',       file: null, proc: 'menu' },
  credits:    { label: 'Credits',        file: null, proc: 'menu' }
};

// Sound effect name -> file path under public/sfx/ and a loudness balance gain.
export const SFX_FILES = {
  // Navigation and menus
  move:         { file: 'sfx/selectmove.wav', gain: 2.0 },              // focus moves between items
  tab:          { file: 'sfx/selectmove.wav', gain: 1.4 },              // tab / category switches
  tick:         { file: 'sfx/scrollmoveclick.wav', gain: 0.95 },        // scroll sequences and rolling numbers
  confirm:      { file: 'sfx/enter.wav', gain: 1.5 },
  back:         { file: 'sfx/normalback.wav', gain: 1.25 },
  lock:         { file: 'sfx/negative.wav', gain: 1.0 },
  error:        { file: 'sfx/negative.wav', gain: 1.0 },
  positive:     { file: 'sfx/positive.wav', gain: 1.4 },                // paint, vehicle and positive confirmations
  message:      { file: 'sfx/messgae.wav', gain: 1.7 },                 // controller / system notices
  important:    { file: 'sfx/importantenter.wav', gain: 0.9 },          // launching an event
  majorEnter:   { file: 'sfx/MAJOREnter.wav', gain: 1.0 },              // a major room fades into view
  majorBack:    { file: 'sfx/majorback.wav', gain: 1.8 },               // the main menu fades back into view
  // Ghost comparison
  ghostIn:      { file: 'sfx/ghostviewenter.wav', gain: 1.25 },
  ghostOut:     { file: 'sfx/ghostviewexit.wav', gain: 1.8 },
  // Garage
  buy:          { file: 'sfx/buy.wav', gain: 0.9 },
  unlock:       { file: 'sfx/unlock.wav', gain: 1.2 },
  rareUnlock:   { file: 'sfx/rareunlock.wav', gain: 1.0 },
  // Results
  achievement:  { file: 'sfx/achivement.wav', gain: 1.0 },
  finish:       { file: 'sfx/tier1championwin.wav', gain: 1.0 },
  champion:     { file: 'sfx/tier2championwin.wav', gain: 1.0 },
  applause:     { file: 'sfx/applaud.wav', gain: 0.75 },
  applauseBig:  { file: 'sfx/majorapplaud.wav', gain: 0.7 },
  applauseHuge: { file: 'sfx/VERYbigapplaud.wav', gain: 0.5 },
  applauseMax:  { file: 'sfx/VERYVERYBIGStadiumApplaud.wav', gain: 0.45 },
  boo:          { file: 'sfx/crowdboo.wav', gain: 0.5 },
  cash:         { file: 'sfx/buy.wav', gain: 0.8 }
};

// Room transition timing in milliseconds. The screen and music fade out together, then
// the screen stays pure black, then the corner spinner shows while the next room is built,
// then the room and its track fade in.
export const ROOM_TRANSITION = {
  fadeOutMs: 700,
  blackHoldMs: 1000,
  spinnerMinMs: 520,
  fadeInMs: 520
};

/** Build the full preload list: menu tracks, room tracks, Music Rally files and SFX. */
export function buildPreloadManifest(musicTracks = []) {
  const entries = [];
  for (const key of ['titleIntro', 'introTransition', 'titleMain']) {
    const entry = MENU_MUSIC[key];
    if (entry?.urls?.length) entries.push({ id: entry.id, urls: entry.urls.slice(), group: 'menu' });
  }
  for (const [room, def] of Object.entries(ROOM_MUSIC)) {
    if (!def.file) continue;
    entries.push({ id: `room.${room}`, urls: Array.isArray(def.file) ? def.file.slice() : [def.file], group: 'room' });
  }
  for (const track of musicTracks) {
    const urls = track.files || (track.file ? [track.file] : []);
    if (urls.length) entries.push({ id: `rally.${track.id}`, urls: urls.slice(), group: 'rally' });
  }
  for (const [name, def] of Object.entries(SFX_FILES)) {
    if (!def) continue;
    const urls = typeof def === 'string' ? [def] : (def.urls || (def.file ? [def.file] : []));
    if (!urls.length) continue;
    entries.push({
      id: `sfx.${name}`, urls: urls.slice(), group: 'sfx',
      gain: typeof def === 'object' && Number.isFinite(Number(def.gain)) ? Number(def.gain) : 1
    });
  }
  return entries;
}
