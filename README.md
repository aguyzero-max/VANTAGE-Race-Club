# VANTAGE: Race Club

A controller-first 3D arcade racing game for the browser. Built with Vite, Three.js and the
Web Audio API, with React and Motion (`motion/react`) driving the title and main-menu
screens; it runs without a backend.

**Play online:** https://aguyzero-max.github.io/VANTAGE-Race-Club/

Pushing to `main` publishes the game to GitHub Pages through
`.github/workflows/deploy.yml` (install, build, upload `dist/`, deploy). The site uses
relative paths, so it works from the `/VANTAGE-Race-Club/` sub-path.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production bundle in dist/
npm run preview  # serve the production bundle on port 3000
```

## Controls

| Action | Controller (standard mapping) | Keyboard |
| --- | --- | --- |
| Throttle | RT | W |
| Brake / reverse | LT | S |
| Steer | Left stick | A / D |
| Handbrake / drift | A | Space |
| Reset to track | Y | R |
| Pause | Start | Esc / P |
| Menus | D-pad / left stick, A confirm, B back, LB / RB tabs | Arrows, Enter, Esc, Q / E |

In the garage, Q / E (or triggers) rotate the showroom camera. Keyboard bindings, deadzone
and steering curve are editable in Settings → Controls. On a touch device, Settings →
Controls shows the Touch Steering choice instead of the keyboard bindings. The controller
layout is fixed to the standard gamepad map.

**Touch (phones and tablets):** the on-screen controls show only when the device tag (user
agent) names a touch device (Android, iPhone, iPad, iPod, Mobile, Tablet and similar). A
desktop or laptop browser keeps the keyboard and controller hints. Add `?touch=1` to the URL
to force the touch UI on a desktop for testing, or `?touch=0` to hide it on a phone.

Taps never zoom the game on phones. Double-tap and pinch zoom are turned off in four layers:
the viewport meta (`maximum-scale=1, user-scalable=no`), a base `touch-action: manipulation` rule
with `pan-y` / `pan-x` on scrolling panels and `none` on the 3D canvas, setting sliders and the
driving pads, cancelled WebKit `gesture*` pinch events plus a cancelled quick second tap, and a
cancelled two-finger move outside the driving pads. If the page still ends up zoomed (older
browsers, rotation), it snaps back to normal scale when the fingers lift.

In a race, steering is at the bottom left and the pedals are at the bottom right:

- **Steering slider (default):** a horizontal track with the knob in the middle. Touch the
track and slide side to side; the offset from the middle sets the steering angle, so small
moves give small corrections. Let go and the knob springs back to the middle.
- **Buttons:** the original ◀ ▶ buttons (full lock left or right).
- **Steering wheel:** a round wheel; drag the rim clockwise or anticlockwise and it turns
  with your finger (up to 110° each way). Let go and it springs back to the middle.

Tap the **STEER** chip above the steering control to switch between slider, buttons and
wheel. The choice is saved and comes back next time.

A reset button (↺) sits beside the chip. On the right, DRIFT and BRAKE are stacked beside
a tall GAS pedal. A pause button sits at the top centre. Every finger is tracked on its
own, so you can steer and hold throttle at the same time. Menus, cards, settings rows and
modals are tapped directly. On touch screens every Settings row has its own controls:
− and + buttons with a slider for numbers, ‹ and › buttons for choices, and a switch for
on/off rows. Controls also offers a Touch Steering choice (slider, buttons or wheel), the
same choice as the STEER chip in a race. Keyboard bindings stay on devices with a
keyboard. The boot button reads
TAP TO ENTER, the race HUD moves clear of the thumbs, and the music result buttons stay
pinned at the bottom of the result sheet. Landscape is the intended play orientation;
portrait works too.

## Main features

- **Time Attack**: five circuits, countdown, laps, checkpoints, medals, personal bests,
  per-track/class records, a 20 Hz ghost that is replayed on retries, and live split delta.
- **Music Rally**: data-driven songs. Each song has its own beat grid: a simple fixed-BPM,
  fixed-time-signature description, or a full metrical `timeline` (one entry per BPM or
  time-signature change, measured from the song's MIDI with `scripts/midi-timeline.mjs`).
  One beat is the denominator note of the active signature (an eighth in x/8, a quarter in
  x/4), a measure holds `numerator` beats, and the HUD beat strip, section labels, measure
  bonuses and beat pulses all follow every change. **The Shattering Circle** (Heaven Pierce
  Her, ULTRAKILL Fraud OST) is supplied: 179 measures, 0:00–6:03, 14 time signatures with 63
  changes (15/8, 13/8, 14/8, 11/8, 7/8, 5/8, 6/8, 11/4, 9/4, 8/4, 6/4, 5/4, 4/4, 2/4) and
  tempo 90, 113, 180 and 225 BPM, in ten sections. TabloidJargonPress (133 BPM, 4/4, 40
  measures, 72.18 s) is configured but its audio file is not supplied yet. During any Music
  Rally the tower windows and neon strips take the colour of the current section. A song can
  add a scripted show (`show.cues` in `src/data/music.js`, run by `src/systems/RallyShow.js`);
  for The Shattering Circle: bars 37–44 (1:24–1:43, the 13/8 and 14/8 run of FRACTURE) make
  the towers sink and rise in slow waves and flash on the beat while the field of view lifts
  from +2.5° to +8°; at DESCENT the towers jolt back into place and the city turns red (sky,
  fog, lights, road lines); at OVERDRIVE the red towers pump on every quarter-note beat with
  stronger flashes; at REPRISE the city returns to normal with section-coloured lights.
- **Missions**: 19 data-driven events across Time Attack, Drift, Speed, Precision, Endurance,
  Music Rally, Class Series and Special. Each has eligibility rules, medals, rewards, unlock
  requirements and optional bonus objectives. Blocked events show every unmet requirement.
- **Vehicles and Garage**: 14 original procedural cars in seven classes. VPI is a calculated
  performance index separate from class and price. VXP is per-vehicle experience that never
  changes performance. Eight upgrade categories recalculate VPI, tier and eligibility live.
  Vehicle comparison, paint unlocks and snapshots are included.
- **Records**: personal bests, mission log, garage progress, local leaderboards with vehicle
  snapshots, and career statistics. All data stays in local storage.
- **Settings**: graphics, audio, gameplay and controls; changes apply live and persist.
- **Presentation**: live 3D showroom on the boot, main menu and garage screens; animated
  track previews on the mission and Time Attack screens; a single shared WebGL renderer with
  HDR bloom, PMREM reflections, dynamic shadows and procedural track worlds. The main menu
  cuts between b-roll shots of the car and, about every 45 seconds, fades the showroom
  background to black and comes back with the next car the player owns.
- **Main menu motion**: the title screen and main menu are rendered with React and animated
  with Motion (`motion/react`, in `src/ui/MainMenu.jsx`). Hero text, the seven menu rows and
  the current-machine card fade and rise in with staggered springs; every row uses spring
  hover / press / focus (about 1.6% scale-up, 1.8% scale-down on press, 14 px focus slide on
  the Play row) and the dark glass rows fade a blue wash, accent rail and arrow in. Play is
  the bright blue primary action (`#116ee0 → #52a2ff → #52c9ff`, the same palette as the
  other primary buttons) with a car-paint finish: 9 tiny specular flakes along the bottom edge
  that twinkle slowly, plus one soft shine that passes across the surface every few seconds.
  Motion values (not React state) drive the glow, flake brightness and shine, so pointer
  movement does not re-render the tree. `prefers-reduced-motion` switches to fade-only,
  static variants. A short guard ignores the synthetic hover that can land on the row under
  a resting cursor when the menu opens, so Play keeps focus until the pointer really moves.
- **Race select (inside the main menu)**: PLAY and MUSIC RALLY open the race select without a
  room transition. All eight mission types are big buttons (2 × 4) with a mini track map, lap
  count and length; the live 3D race preview stays in the middle and the right panel lists the
  events of the highlighted type. Keyboard, controller or hover focus updates the 3D preview
  (after a 180 ms settle so sweeping across tiles does not rebuild a track for every step) and
  the panel. Choosing a type loads its event section through the normal room transition (fade,
  black, spinner). The event section keeps compact event cards, the live preview in the middle
  and the full briefing on the right with one CHOOSE CAR button pinned to the bottom of the
  panel, so it stays on screen without scrolling. Back in the event section returns to the
  race select with that type highlighted; Back in the race select returns to the root menu with
  no transition. The Fraud Layer event keeps its EXCLUSIVE / FRAUD LAYER ONLY chip.
- **Event flow (controller-first)**: in the event section, keyboard, controller or hover focus
  on an event card updates the briefing and the 3D preview as you move; pressing A / Enter on
  an unlocked event opens the garage filtered to the car classes that event allows (for
  example First Light shows only the STREET tab, Coastal Ton shows SPORT, MUSCLE and SUPER,
  and Project Solstice shows only the Solstice 01). The garage is titled CHOOSE YOUR CAR,
  shows an EVENT REQUIREMENTS strip (required class or vehicle, VPI window, how many cars are
  ready) and marks each car ELIGIBLE / NOT ELIGIBLE with the reason. Locked events stay in the
  event list and explain what unlocks them. LB / RB step only through the allowed class tabs
  and leave focus on the displayed car. Pressing A / Enter on an owned car selects it and
  opens a start overlay over the 3D car: a big glossy blue START pill with a medium BACK pill
  below it, the event name, track, format and the picked car with its eligibility. START
  launches the event; BACK (or B, Esc, or a click on the backdrop) closes the overlay and
  returns to the garage with the car still highlighted. A car that does not meet the event
  rules gets a red CAR NOT ELIGIBLE pill with the reasons listed under the car card; pressing
  it repeats the reason as a toast and does not start the race. Free garage visits from the
  main menu and Time Attack's garage never show the overlay.
- **First-mission story cutscene (fresh save only)**: on a fresh save, the first Play / Enter at
  the title screen does not open the main menu. The normal loading transition (fade, black,
  spinner) opens a black narration screen: "Finally..." appears and
  `FirstMissionIntroBuildup.wav` starts under it. A / Enter / a click / a tap advances one line
  at a time (B and Esc do nothing here). The first Next fades slowly from black into slow
  B-roll of the car in a very dark showroom room, where only its silhouette reads, with the
  lines "You made it into the club.", "You have a lot of things ahead of you...", "But that
  hasn't stopped you, hasn't it?", "That doesn't meant its gonna be easy, though.", "You have
  ranks to climb,", "People to beat,", "Races to win..." and "You are in...". Next on "You are
  in..." shows "But you have to fight to STAY in." while the room fades slowly back to black.
  From "You have ranks to climb," (the second half of the narration) the first event is built
  in the background while the lines keep coming: the track, the car on the starting line and
  the intro cue are prepared off screen (the dark-room B-roll and the buildup music keep
  playing), and a small spinner with the label PREPARING TRACK fades in at the bottom right,
  then fades away when everything is ready. The last Next cuts the buildup and cuts straight
  from black to the starting-line B-roll with no loading screen: `CutsceneIntroSTART.wav`
  starts on the cut as the track appears. If the preload has not finished when the last Next
  is pressed, the black screen is held until it is ready; if it failed, the event starts
  through the normal loading screen instead. B-roll shots of the car on the starting line cut
  every 2 beats at 70 BPM for the first half
  of the track; at half the camera faces the car head-on; it then eases back (ease in-out) in
  a crane move over the car to the normal driving camera while the HUD fades in. The usual
  3-2-1 countdown follows, GO lands on the last sample of `CutsceneIntroSTART.wav`, and
  `FirstMissionLoop.wav` (queued on that exact sample) continues the song as the race music
  until the race ends. Pause is disabled until GO. The cutscene plays once: the save stores
  `story.introDone` when the first event starts, so later visits open the main menu, and RETRY
  or RESTART after the intro go straight to the countdown.

### Fraud Layer alternate track (exclusive to The Shattering Circle)

The Music Rally mission **The Shattering Circle // Fraud Layer** (`music_rally_shattering_fraud_001`)
is an exclusive alternate track for the same song. It uses the same supplied OGG and the
same 179-measure beat grid, but races the new `fraud` circuit: a circular hotel corridor
(160 m radius, 24 m wide, about 1005 m). The track has `exclusive: true`, so Time Attack,
the leaderboards and every other event hide it; only this mission offers it (the mission
card and briefing show an EXCLUSIVE badge).

The Metropolis mission keeps its tower show. On the Fraud mission the Metropolis city show
(`RallyShow`: tower waves, FOV boost, camera shake) is switched off. The Fraud environment
runs its own show, and nothing in it moves the camera.

Environments (all built in code from `src/world/fraudKit.js` and `src/world/fraudTheme.js`):

- **Hotel ring** (always present): red damask carpet with gold trim, burgundy wallpaper,
dark wood wainscot, coffered ceiling, 56 tall closed doors, 4 doorways that open into
darkness, 12 swinging brass chandeliers with candle bulbs and crystal drops, wall sconces
and red velvet curtains flanking the portals.
- **Office pocket ring** (behind the outer wall): grey tile floor, drop ceiling with
fluorescent panels, blue-grey walls, two rows of tall filing cabinets, 3 cubicle clusters
(fabric partitions, desks, monitors, chairs), loose office chairs, a cold fluorescent light
and 2 vending machines.
- **Supermarket pocket ring** (behind the inner wall): cream diamond-tile floor, yellow tile
wall, hanging fluorescent tubes, grocery shelf gondolas, 12 static freezers plus 6 animated
freezers whose glass doors swing open, 2 checkout lanes, mannequins and empty carts.
- **Portals**: 8 wide portal bays (7 m × 8 m) in the outer wall (to the office ring) and 4
(9 m × 8.2 m) in the inner wall (to the supermarket ring). Each bay has a heavy wooden frame,
a gold lintel, a dark shutter while closed, and a neon frame that glows once it opens. The
opening itself is never covered, so the pocket room is visible while driving past. The bays
open one after another: two outer bays are already open during the opening phase, the rest
open through FIRST DEVELOPMENT, and the supermarket bays open on the 13/8 run. At rest each
pocket ring sits outside the hotel, and through FIRST DEVELOPMENT and SLOW COLLAPSE the rings
creep into the corridor (office ring down to 0.85, supermarket ring up to 1.16) so the
corridor becomes part hotel, part office, part supermarket before VIOLENT REASSEMBLY.
- **Loose objects and debris**: 6 mannequins, 8 office chairs and 4 carts orbit, fall and
tumble through the corridor in PEAK CHAOS and the coda. A 30-piece debris pool (ceiling
tiles, product boxes, carpet pieces) drops near the player on beats and accents.

How it is driven: `src/systems/FraudShow.js` holds the phase table (measures, real times,
tempo, dominant environment) and pure helpers (`fraudPhaseAt`, `fraudChaosSubAt`,
`fraudDominantAt`). `src/systems/FraudController.js` turns the beat state (`measure`,
`beatPhase`, `beatEvent`, `beatInMeasure`, `timeSignature`, `bpm`, `energy`,
`adjustedSeconds`) into targets every frame: ring spin, pocket-ring scale (how far they
slide through the corridor), the office ring flip, tilts, lifts, the warm hotel / cold
fluorescent lighting mix, portal state, cubicle slams, freezer doors, prop slides, debris
and tumbling furniture. Section and tempo markers are hard triggers; in the track preview
the theme shows all three environments at once.

Timed structural breakdown (0-based measures = bar − 1; times are the real positions in
`theshatteringcircle.ogg`):

| Phase | Bars | Measures | Time | Tempo | Hard trigger and environment |
|---|---|---|---|---|---|
| OPENING CHARADE | 1–24 | 0–23 | 0:00.00–0:53.33 | 180 | IGNITION 0:00, ORBIT 0:20, RETURN 0:33.33. Hotel corridor turning slowly, with two outer bays already open onto the cold-lit office ring. Chandeliers sway unevenly with extra swing on the last pulse of every bar (the 15-pulse in 15/8). Carpet ripple grows. Some doors open into darkness. |
| FIRST DEVELOPMENT | 25–45 | 24–44 | 0:53.33–1:42.67 | 180 | FRACTURE 0:53.33. The other office bays open one by one (all 8 by 1:17.00) with cold fluorescent light while the office ring creeps into the outer half of the corridor; inner supermarket bays open on the 13/8 run at 1:24.33 and the supermarket ring creeps in from the inner wall. Vending machines slide in at 1:07.33; grocery shelves slide in at 1:24.33. The 13/8–15/8 run (bars 37–44, 1:24.33–1:42.67) drives bigger chandelier swings, neon portal frames and long carpet ripples. |
| SLOW COLLAPSE | 45–65 | 44–64 | 1:42.67–2:25.01 | 113 | DESCENT. Rotation nearly stops. Carpet sags and sways; office ceiling tiles and product boxes drop; freezers tilt and swing open; both rooms keep pushing in (office ring 0.85, supermarket ring 1.16) so office floor and ceiling and supermarket shelves cut across the corridor; warm light dims while cold light mixes in. |
| VIOLENT REASSEMBLY | 66–89 | 65–88 | 2:25.01–3:00.55 | 225 | OVERDRIVE. Everything snaps back: office and supermarket rings scale into the corridor and spin in opposite directions; cubicle clusters slam in on bar-end accents; light strobes warm/cold every quarter-note beat; debris flies. |
| PEAK CHAOS / LAYER FRACTURE | 90–154 | 89–153 | 3:00.55–5:25.56 | 180, 113 in ECLIPSE | REPRISE 3:00.55, REFRACTURE 3:33.88, ECLIPSE 4:43.21. All three environments overlap. One dominates for 4 measures (and at each section marker) by lighting and ring scale before another crashes in. Rooms slide and lift. In ECLIPSE the office ring flips upside down (its ceiling becomes the floor) and motion slows. Mannequins, chairs and carts tumble. |
| RETURN & RECAPITULATION | 155–177 | 154–176 | 5:25.56–5:59.43 | 225 | SHATTER. Every 4 measures the hotel ring tries to lock back into the opening shape and fails: the rings are thrown apart again with debris and a light crash. The office ring stays flipped. |
| CODA / DISINTEGRATION LOOP | 178–179 | 177–178 | 5:59.43–6:03.43 | 180 to 90 | All three rings collapse inward to the centre and shatter (light flash, debris, rooms hidden), then reset into a more broken opening corridor: 4 chandeliers dark and tilted low, 10 doors missing, 1 outer portal left ajar, a ripple that will not settle. |

Environment event timestamps inside the song (same measures as the Metropolis show cues:
wave 1:24.33–1:42.67, jolt/red 1:42.67, pump 2:25.01–3:00.55):

| Time | Bar / measure | Event |
|---|---|---|
| 0:00.00 | 1 / 0 | Hotel corridor starts with two outer bays open onto the office; slow turn, chandelier sway, ripple begins |
| 0:20.00 | 9 / 8 | ORBIT: ripple grows, chandeliers swing wider |
| 0:33.33 | 17 / 16 | RETURN: opening loop repeats |
| 0:53.33 | 25 / 24 | FRACTURE: the other office bays start opening one by one; office ring starts creeping into the corridor |
| 1:07.33 | 29 / 28 | Vending machines slide in and lock |
| 1:17.00 | 33 / 32 | All 8 office bays open |
| 1:24.33 | 37 / 36 | 13/8 run: supermarket bays open, grocery shelves slide in, supermarket ring creeps in, chandelier waves and carpet ripples |
| 1:40.17 | 44 / 43 | 15/8 bar ends the build |
| 1:42.67 | 45 / 44 | Collapse hit (same measure as the Metropolis jolt/red cue): rotation slows, carpet sags |
| 1:43.33 | 46 / 45 | DESCENT 113 BPM: ceiling tiles drop, freezers tilt open |
| 2:25.01 | 66 / 65 | OVERDRIVE 225 BPM: violent reassembly, cubicle slams, warm/cold strobe |
| 3:00.55 | 90 / 89 | REPRISE: peak chaos begins, dominance switches every 4 measures |
| 3:33.88 | 107 / 106 | REFRACTURE: office crashes in as dominant |
| 4:43.21 | 135 / 134 | ECLIPSE (113 BPM from 4:43.88): gravity flips, motion slows |
| 5:25.56 | 155 / 154 | SHATTER 225 BPM: return attempts to lock, and fail |
| 5:59.43 | 178 / 177 | CODA 180 BPM: collapse inward and shatter |
| 6:02.10 | 179 / 178 | Final held chord (90 BPM): reset to the more broken opening corridor |

## Audio system

All audio listed in `src/data/audio.js` is fetched and decoded once at boot.

- **Boot splash**: every page load opens on a black screen while everything important
  preloads (decoded audio, bundled fonts, boot screen, first 3D showroom frames).
  "AGuyProductions", "ABot Intelligence" and "presents…" pop up, hold for 2 s, then the
  corner loading wheel fades in and stays until preloading is done. The text then fades out
  over 3 s while `titleintro.ogg` starts, and the black fades away as the title screen
  settles into frame. Input is ignored until the black is gone.
- **Title screen**: `titleintro.ogg` loops, started as the splash text begins to fade.
- **Seam-free joins**: every supplied-music hand-over (title intro loop, intro → transition,
  transition → main, main loop and room loops) overlaps the next track 10 ms (0.01 s) over the
  outgoing tail with an equal-power crossfade. Each track plays to its natural end; the short
  overlap blends the file's own fade to silence under the incoming start.
- **First main-menu visit in a session**: the current `titleintro` pass finishes, then
  `introtransistion.ogg` and `titlemain.ogg` play with that 10 ms crossfade between them (each
  track starts 10 ms before the previous one ends), and `titlemain` loops. Later visits to the
  main menu start `titlemain` directly.
- **Room transitions**: going between the main menu and a major room (mission browser, Time
  Attack, garage, records, settings, credits) fades the screen and music out over 0.7 s,
  holds pure black for 1.0 s, shows a spinner in the bottom-right corner while the room is
  prepared, then fades into the room while its track starts. Same-room navigation (tabs,
  categories, track choice) changes instantly.
- **Room tracks**: each room has a slot in `ROOM_MUSIC`. Rooms without a supplied file use the
  procedural fallback track.
- **Story cutscene music**: `public/audio/cutscene/` holds the three 70 BPM WAV tracks
  (`FirstMissionIntroBuildup.wav` 27.45 s, `CutsceneIntroSTART.wav` 13.73 s,
  `FirstMissionLoop.wav` 58.30 s). They are added to the boot preload only when the story has
  not been seen yet, so returning players do not download them. The loop is queued on the audio
  clock at the exact sample where the intro track ends; if a file is missing the cutscene
  still runs on a 13.73 s fallback clock and the race uses the procedural track.
- **Sound effects**: the supplied 23-file SFX pack (`public/sfx/`) is preloaded at boot and
  mapped in `SFX_FILES` with a per-sound loudness balance. It covers menu movement, tabs,
  confirm/back/blocked, positive confirmations, major room enter/back, event launch, notices,
  purchases, unlocks (normal and rare), achievement, finish/champion jingles, crowd applause
  and boos, ghost view in/out, and the scroll/ticker click. Unmapped names keep their
  built-in sound.
- **Scroll and ticker click (`scrollmoveclick.wav`)**: plays once per item passed when a focus
  move scrolls a list or panel, and once per step when reward credits/VXP, the top-bar credit
  balance, or garage VPI after an upgrade roll to their new value and ease to a stop.
- **Engine loops**: 12 loops in `public/audio/engines/` (`.ogg` with an `.mp3` fallback),
  cut from the CC0 1.0 *Car Engine Sounds* collection on the Internet Archive
  (<https://archive.org/details/car-engines>). Each combustion profile has a low-rpm and a
  high-rpm loop (Honda Civic Type R for inline-4, Lancia Delta HF Integrale for turbo
  inline-4, Porsche Cayman S for flat-6, Dodge Challenger Hellcat for V8, McLaren 720S for
  high-rev V8, Aston Martin Vulcan for V12). In a race the loop playback rate follows RPM,
  the two loops crossfade from low to high RPM, and a lowpass filter opens with throttle.
  The electric profile, tyres, countdown/beat cues and race music stay synthesised at runtime.

See `public/audio/README.md` for exactly which files go where and how to add more.

## Current asset status

- **Supplied and wired**: story cutscene music — the three WAV files in
  `public/audio/cutscene/`; main menu music — `public/audio/menu/titleintro.ogg`,
  `introtransistion.ogg`, `titlemain.ogg`; Music Rally song — `public/audio/theshatteringcircle.ogg`
  for The Shattering Circle (9.2 MB OGG, 381.3 s, music ends at 363.43 s); sound effects —
  all 23 files of the supplied pack in `public/sfx/`; engine loops — 12 loops (6 profiles ×
  low/high RPM) in `public/audio/engines/` from the CC0 *Car Engine Sounds* collection
  (<https://archive.org/details/car-engines>).
- **Not supplied yet**: the Music Rally song TabloidJargonPress and room music for the other
  rooms. Music Rally shows a clear beat-clock fallback and HUD warning until the song is
  added; it never substitutes another song. Rooms without a track use the procedural fallback.
- **Original/procedural**: all vehicles, circuits, scenery and textures; the electric
  engine voice, tyre sounds, countdown/beat cues, race music and fallback room music.

## VANTAGE 2.0

Version 2.0.0 rebuilds the save system and applies the game-feel, audio-design,
performance and game-UI skills across the game.

### Save system v2

- **Storage**: `localStorage` keys `vantage-race-club.save.v2.auto` (the live profile),
  `vantage-race-club.save.v2.slot1` to `.slot3` (manual snapshots), each with `.tmp` and
  `.bak` companions. The old key `vantage-race-club.save.v1` is only read at boot; after a
  transfer or a new save it is archived as `vantage-race-club.save.v1.migrated`.
- **Envelope**: `{ format: 'vantage-save', version: 2, slot, savedAt, checksum, data }`.
  The checksum is FNV-1a over the serialised `data`; a save that fails the check, fails
  validation or cannot be parsed is rejected on load. Saves with a newer `version` than
  the game understands are refused and never overwritten (autosave switches off and the
  boot toast says so).
- **Writes**: every write goes to `.tmp`, is read back and verified, then the previous
  primary is copied to `.bak` and the `.tmp` is promoted to primary. A failed write
  (including a full storage quota) rolls back and reports `NO_SPACE`.
- **Loads**: the primary is checked first; if it is missing or damaged the `.bak` copy is
  used (boot toast `BACKUP_USED`). If both are damaged, the files are quarantined as
  `.corrupt` and a fresh profile starts with a notice (`CORRUPT`, or the specific check code).
- **Migration chain**: `MIGRATIONS = { 1: v1 -> v2 }`, a pure function. It keeps every
  existing field, stamps `updatedAt`, adds `migrated: { from: 1, to: 2, at, app: 'VANTAGE 2.0' }`
  and fills in the story rule for old saves that have no `story` field.

### Pre-splash save gate

When an old v1 save is found and no valid v2 auto save exists, the game shows a gate
**before** the "Presents…" splash. No auto save is written while the old save is still
pending.

1. **Choice**: a summary of the old save (credits, vehicles, races + events, missions won,
   last car, created date) with **TRANSFER MY SAVE** and **START A NEW SAVE**. If the old
   save cannot be read, the card shows a problem line first.
2. **Progress**: transfer runs six steps (reading the old save, checking the save version,
   upgrading the save to v2, writing the new auto save, verifying the new save, archiving
   the old save); a new save runs four steps (archiving the old save, creating a new save,
   writing the new auto save, verifying the new save). Each step shows a status and a
   percentage bar.
3. **Confirmation**: `SAVE TRANSFERRED` or `NEW SAVE READY` with a summary of the result.
   **CONTINUE** drops the player into the "Presents…" splash and then the game as usual.
4. **Errors**: `TRANSFER FAILED` or `NEW SAVE FAILED` with what happened, the specific
   reason, a reason code (`LEGACY_DAMAGED`, `LEGACY_MISSING`, `NEWER_VERSION`,
   `UPGRADE_FAILED`, `ARCHIVE_FAILED`, `NO_SPACE`, `WRITE_FAILED`, `VERIFY_FAILED`,
   `STORAGE_BLOCKED`, or `UNKNOWN`), and recovery buttons. Failed transfers leave the old
   save untouched and offer TRY AGAIN and START A NEW SAVE; a failed new save leaves the
   old save in place and offers TRY AGAIN and PLAY WITHOUT SAVING (saving stays off for
   that session, with a notice after boot).

The gate works with keyboard, controller and pointer input. If both an old save and a
valid v2 auto save exist, the v2 auto save wins and the leftover old save is archived
quietly.

### Save slots in Settings

Settings has a **SAVE SLOTS** tab with the AUTO SAVE card and SLOT 1 to 3. Each card shows
the car, credits, vehicles, races + events, licence level and the save time and size.

- **SAVE HERE** copies the current profile into an empty slot immediately.
- **OVERWRITE**, **LOAD** and **DELETE** ask for a second press on the card (CONFIRM / CANCEL)
  before they run. LOAD replaces the live AUTO save with the slot and keeps the previous
  AUTO save as its `.bak` copy.
- Slots use the same envelope, checksum and atomic write as the AUTO save, so a damaged
  slot shows as damaged instead of loading; a slot that lost its primary falls back to
  its `.bak`.

### Game feel

- **Camera shake**: trauma-based (shake strength is trauma squared, decays in real time);
  heavy barrier contact adds 0.55 trauma, Music Rally show events use the same channel.
- **Hit-stop**: a heavy barrier hit freezes the physics step and the race clock for 55 ms
  while the camera and HUD keep running.
- **GO kick**: a short field-of-view punch on GO that fades with the GO flash.
- **HUD feedback**: a GO flash, an impact flash with a speedometer kick, checkpoint, lap
  and best-lap flashes, and a speed vignette that fades in above about 55% of top speed.
  Flashes respect the **Impact Flash** setting and `prefers-reduced-motion`; camera shake
  respects **Camera Shake**.

### Audio design

- A master limiter (`DynamicsCompressor`, threshold -3 dB, ratio 12) sits before the output
  so stacked engine, music and effect layers stay near -3 dBFS.
- Volume sliders map to gain with a `x^1.7` curve, giving finer control at low volumes.
- Repeated sound effects vary their pitch by about ±4% and level by about ±7%, except UI
  and reward sounds.

### Performance and UI

- **Dynamic resolution**: in a race or preview with Resolution set to AUTO, the render
  scale drops 15% after about 2.4 s below roughly 42 fps (EMA frame time over 24 ms) and
  rises 10% after about 6 s above roughly 57 fps (under 17.5 ms), between 0.6x and 1.0x.
  Stalls over 600 ms (tab switches, first-frame shader work) are ignored. It can be
  switched off in Settings -> Graphics (**Dynamic Resolution**).
- New Settings rows: **Dynamic Resolution** (Graphics) and **Impact Flash** (Gameplay).
- Safe-area padding on the top bar, help bar, page screens, main-menu hero and modals for
  notched phones; reduced-motion rules hide the speed vignette and flashes.
- Credits show **BUILD 2.0**; `package.json` version is `2.0.0`.

## Verification notes

Story cutscene (checked in the preview browser with a fresh save; the preview machine renders
in software at about one frame per second, so it is not a test of smooth playback or of
sample-accurate timing): the title button opens the room transition and lands on the black
"Finally..." screen (not the main menu) with the buildup track playing and the showroom in its
dark cutscene mode; A / Enter and clicks advance all ten lines in order; Escape does not leave
the cutscene; the first Next fades the backdrop from 1 to 0 over 3.2 s into the dark B-roll and
the last line fades it back to 1 over 2.6 s; every cutscene audio file decoded at boot
(27.446 s, 13.7277 s, 58.299 s) only on the fresh save. The last Next showed the loading
screen, then the race in its cutscene state: HUD hidden, B-roll camera on the car at the
starting line, camera at the car's front (facing the car, HUD still hidden) at the halfway
split, HUD visible and camera lifting over the car during the ease back, the camera exactly on
the chase rig (position/fov) when the 3-2-1 countdown began, GO and the race loop music at the
end of the intro, and First Light running with `story.introDone` saved. The race loop source
was queued at the same audio-clock sample where the intro cue ends (both 82.672 s), so the
music continues through GO even when the run starts late. The preview's slow frames meant GO
appeared about half a second after the cue end in the room, and the first race frame stalled
for several seconds, so the exact GO-to-last-sample timing and the feel of the camera moves
still need a check on real hardware with sound on. Not checked: phone/touch layout of the
cutscene text, reduced-motion behaviour, and the case where an audio file fails to load (the
fallback path is covered by code, not by a run).

Story preload (checked on the dev build in the preview browser with a fresh save; the preview
machine's slow first race frame is not a test of real-device smoothness): the background
build starts on the sixth line ("You have ranks to climb,"), where the bottom-right indicator
fades in (fully opaque in a screenshot) while the showroom stays the active scene, the race
waits in state `prepared`, the buildup music keeps playing, the intro cue has not started and
no attempt is recorded yet; the build took about 0.66 s on the preview machine and the
indicator then faded out. The last Next showed no loading screen at all (never present in the
dom): the race screen appeared in its cutscene state with the intro cue playing, the race loop
queued, the HUD hidden for the reveal, the attempt recorded once, and the run went on to GO
and running with the `cutscene.loop` music. With the preload deliberately slowed and Next
pressed on the last line before it finished, the black screen held (indicator still up, buildup
still on, no cue) and cut to the B-roll the moment the preload finished, again with no loading
screen. With the background build forced to fail, the same Next fell back to the normal
loading screen and started the cutscene race as before. Not checked on real hardware: how long
the background build takes, the 60 ms paint gap before it starts, and whether the shader
warm-up removes the first-frame stall on a real GPU.

Tested in a desktop Chromium browser: preload and decode of all three menu tracks and all 26
mapped SFX names (23 unique supplied files, per-sound gains applied); the title loop; the
seam-free overlaps (music-bus output tapped during the title intro loop wrap, the
intro → transition and the transition → main hand-offs: level stayed steady with no drop,
where plain back-to-back playback showed a 20–27 dB hole for about 10 ms); cancellation of an
already-queued intro pass when Enter is pressed just before a hand-over; the later-visit main
theme; stopping the chain on a room transition; the full
fade/black/spinner/fade-in room transition with majorEnter / majorBack stingers; return to
main; Music Rally with a temporary test track in real-audio mode (start, pause, resume) and
the missing-file beat-clock path; The Shattering Circle in real-audio mode (preload and
decode of the 381.3 s OGG, briefing: 90–225 BPM, 14 time signatures, 63 changes, 179
measures, 06:03; live race: HUD beat strip 15 dots in 15/8, 13 in 13/8, 4 in 4/4, 5 in 5/4,
section names, pulse 166.7 ms at 180 BPM x/8, 531 ms at 113 BPM 4/4, 133.3 ms at 225 BPM
13/8, 666.7 ms in the final 90 BPM bar, and the Music Rally result screen); Time Attack race
flow with the rewritten audio system
(important → ghostIn → countdown → go → finish → crowd → reward tick); scroll ticks when
focus moves scroll the garage list and tab strip; tick-by-tick rolling of the reward VXP,
result credits probe, top-bar credit balance and garage VPI after an upgrade; and production
build.

Touch controls (first pass) were tested in the preview browser with the touch UI forced on
(`?touch=1`) at phone sizes (844×390 landscape, 390×844 and 360×740 portrait, 320×700, and
1024×768 tablet): boot tap, main menu, Music Rally briefing and launch; on-screen buttons
feed `input.getDrive()` (multi-touch pointer events: GAS + right steer reads throttle 1,
steer 1; releasing one finger keeps the other), holding GAS drove the car to 22 km/h with
the HUD speed matching, the pause button opened the pause modal and RESUME closed it, and a
full Music Rally run reached the result screen with the pinned action buttons (RETRY
restarted the race). Box checks at those sizes showed no overlap between touch buttons and
HUD panels and no off-screen buttons. Not checked on a real phone, not with real
multi-finger touch input, and not with Safari or iOS safe areas.

Touch controls were finalized (slider / buttons / wheel steering, user-agent-only touch
detection, steering direction fixed for every input). Checked with a headless physics and
camera projection test: pressing right (keyboard, controller stick or touch) now turns the
car to screen right. The slider, wheel drag, mode chip and layout sizes were not tried in a
browser after this change; check them on a real phone.

Touch settings were checked on the live build with `?touch=1` in the preview browser at
376×616: every row rendered its own controls (− / + buttons 48×44 px with a slider for
ranges, ‹ / › steppers for choices, a switch for toggles). Tapping ‹ / › changed Render
Resolution, Effects and Touch Steering; −, + and a slider drag changed Master Volume; the
Anti-aliasing switch toggled ON / OFF; keyboard / controller navigation still adjusted the
focused row. Controls replaced the keyboard rows with a Touch Steering choice and one
KEYBOARD ONLY note. With `?touch=0` the desktop rows stayed unchanged (buttons, ‹ › hints,
keyboard remap rows). Not checked on a real phone or in portrait-only browsers.

Phone zoom blocking was checked on the dev build in the preview browser with a phone user
agent and touch emulation at 390×844: the viewport meta has `maximum-scale=1` and
`user-scalable=no`; the computed `touch-action` is `manipulation` on the page and buttons,
`pan-y` on screens and panels, and `none` on the 3D canvas and the driving pads. A quick second
`touchend` is cancelled (the first is not), `gesturestart` is cancelled, a two-finger
`touchmove` outside the driving pads is cancelled, and taps on the driving pads are left
alone. A normal touch tap on Play still opened the race select, and the viewport stayed at
scale 1. Not checked: a real iPhone or Android phone, where the double-tap zoom happened —
the desktop emulator did not zoom even before this change, so the fix still needs one
double-tap test on the phone that showed the problem.

Engine loops were checked by measurement, not by ear. Each loop was cut from a steady
section of its source recording (stable loudness and spectral centroid), normalised to the
same RMS, and checked after OGG encoding for a clean wrap: the jump from the last sample to
the first is at most about 2.3× the typical sample-to-sample step inside the loop. A
headless test of AudioManager (stubbed Web Audio) confirmed the idle / mid / redline
behaviour: low loop full and high loop silent at idle, equal-power 0.707 / 0.707 crossfade
at mid RPM, high loop full at redline, playback rate and level rising with RPM, the
oscillators reduced to a sub layer, a single remaining layer still audible, EV with no
recorded layers, and stopEngine fading the loops out. On the live build in the preview
browser all 12 loops decoded at boot (43 preload entries, only the known missing Music
Rally track failed), a Time Attack race in the selected inline-4 car ran at idle values in
the countdown, crossfaded low → high as RPM passed the middle of the range, dropped back to
the low loop after a gear shift, and released the loops on quitting the race. Nobody has
listened to the loops here: check by ear that the engine character suits each car and that
the idle level is comfortable.

Main menu motion was checked on the live build in the preview browser (Chromium, 1440×900):
the entrance started hidden (opacity 0, rows 22 px low) and settled with the hero text, all
seven rows and the current-machine card at rest; Play rendered the bright blue gradient at
the full 430 px row width with 9 flakes and the shine layer under the label. Focusing or
hovering Play slid it 14 px and scaled it to 1.022, raised the paint glow (0 → 0.5) and flake
brightness (0.55 → 1); pressing scaled it to 0.982 with a higher glow that settled back on
release; hovering Garage tweened its tint layer to full, its arrow 5 px right and its
numbers to cyan while Play returned to idle. Arrow keys moved focus Play → Garage → Play,
Enter on Play opened the Missions room through the normal room transition (menu unmounted)
and Escape returned to a freshly mounted menu with Play focused. After clicking PRESS ENTER
with the pointer resting where the Records row appears, Play stayed focused. With
`prefers-reduced-motion: reduce` the rows and title were fade-only, the shine sat still at
the edge, the flakes stopped twinkling and hover did not scale. At 376×616 with the touch
UI on, the seven rows were 329×44 and fully on screen. No React or Motion console errors.
The preview browser renders at only a few frames per second, so the spring feel and
smoothness at 60 fps were not judged by eye; check them on real hardware. Firefox, Safari
and real phones were not tried.

Race select was checked on the live build in the preview browser (Chromium, 1440×900). Enter
on Play, or the Music Rally menu entry, opened the race select with `transitioning` false, no
room-transition element and the screen still `main`; a mouse click on Play did the same. The
eight tiles were 236×161 (2 columns, y 168–838) with no page scroll, the preview column was
454 px wide with its track HUD (417 px) inside it, and the info panel had no overflow; only
the long Fraud Layer event name ellipsised in the info list. Arrow keys moved focus Time
Attack → Drift → Precision → Music Rally, and each step updated the info panel, the help text
and the 3D preview key (metropolis → industrial → future → metropolis). Enter or a mouse
click on a tile started the room transition (fadeOut, black, spinner, roomReady, fadeIn, done)
and opened that category's events. In the event section every category fitted without page
scroll: cards 90 px high, 5 cards in Class Series, with the action button pinned at the
bottom of the briefing inside the view. Music Rally scrolled by 23 px in the briefing (44 px
with the two-line Fraud Layer title) with the button still pinned; the Fraud Layer briefing
showed its FRAUD LAYER ONLY chip. Back in the
event section ran the transition back to the race select with the category highlighted and
the preview kept; Back in the race select returned to the root menu immediately with the
showroom restored. At 376×616 with `?touch=1`, the race select showed all eight tiles
(161×88, rows y 187–560) above the help bar with no horizontal overflow, the info panel below
the fold, and on the event section the pinned action bar (50 px) was visible at page top and
while scrolling. The console held only the known AudioContext and WebGL ReadPixels warnings
and the 404 for the missing `tabloidjargonpress` audio. Not checked: gamepads, real phones,
Firefox and Safari, reduced motion on the new race select, the 1101–1320 px breakpoint by eye,
and spring smoothness at 60 fps.

The event flow was checked on the local dev build in the preview browser by feeding the same
events a standard gamepad sends (confirm = A, back = B, nav = D-pad, tab = LB / RB) through
`input.pushTestEvent`. In the Music Rally event section, pad Down / Up moved focus across
the three events and, without pressing A, the briefing title followed (TabloidJargonPress →
The Shattering Circle → Fraud Layer → back). Pad A on The Shattering Circle opened the
garage after the room transition with focus on the Falcon S card, the title CHOOSE YOUR CAR,
all class tabs (open class event), an EVENT REQUIREMENTS strip reading 7 OF 14 CARS READY
and an ELIGIBLE panel for the displayed car. Pad A on the car opened the start overlay with
focus on START: the garage screen was hidden behind the overlay, the blue START pill was
centred with BACK below it and the hint row at the bottom, and the event and car text read
back correctly. Pad Down moved focus to BACK; A closed the overlay and returned focus to the
Falcon S card; B on the overlay did the same; A on START showed the loading layer and
started the race (countdown, HUD active, Music Rally, Falcon S, Metropolis). First Light
(Street only) opened with the tabs STREET and BACK TO EVENT, the requirement strip CLASS
STREET, VPI 200–360, 1 OF 2 CAR READY, cards Falcon S [ELIGIBLE] and Corsa Line [LOCKED], and
an eligible START overlay. Pad B in that garage returned to the event section with the First
Light card focused. Pad Down to the locked Metropolis Speed Trial and A kept the event
section open and showed the unlock toast (Complete 2 missions…). Coastal Ton (Sport / Muscle
/ Super) opened with exactly those three tabs and focus on Apex GT, and LB / RB cycled
SPORT → MUSCLE → SUPER → SPORT with focus moving to the displayed car each time (Apex GT,
Brute 440, Stratos V8). With Falcon S test-upgraded to VPI 437, First Light's garage marked
it NOT ELIGIBLE, read 0 OF 2 CARS READY, and the overlay showed a red CAR NOT ELIGIBLE pill
with the VPI reason under the car card; pressing A on it showed the toast and did not start
a race. With 5 missions marked complete in a test save, Project Solstice opened with only
the SPECIAL tab and the single Solstice 01 card, and its overlay read START and eligible.
Free garage and Time Attack's garage showed no requirement strip and never opened the
overlay. Console: only the known AudioContext autoplay and WebGL ReadPixels warnings. Not
checked: a real gamepad, touch at phone sizes after this change (the overlay has phone and
short-screen rules), reduced motion on the overlay, and Firefox / Safari.

Not verified here: real controller hardware, audible playback on a phone or Safari, and the
timing/feel of the rolling animations and scroll ticks in a non-throttled browser (the
preview browser stretches timers, so rolls were observed in a few large steps instead of a
smooth ease-out). Music room tracks were tested with a temporary buffer alias to confirm
the per-room loop path.

The Shattering Circle beat grid comes from the supplied MIDI file (480 PPQ, 68 metrical
events; the MIDI itself was unfolded from the score's repeats, and its bar count, tempo
map and the audio length were checked against the OGG). Onset alignment was measured
between the MIDI note onsets and the audio waveform: 0–10 ms lag in the opening 80 s and
the same quiet/loud pattern at 176–193 s (the soft single-note runs and the held chords).
Nobody has listened to it here: check by ear that beats land on the music, especially in
the 225 BPM 13/8 passages. The audio rings out for about 18 s after bar 179; the rally
ends at the last bar line (6:03.43) and the ring-out is cut when the results open.

Fraud Layer alternate track: checked with a headless simulation of the built world against
the real song clock (0 s to 364 s at 20 fps, 7,280 frames, no runtime errors): the 7 phases
and the REPRISE / REFRACTURE / ECLIPSE sub-sections start on their exact grid times; portal
opening, prop slides, cold/warm light mix, sag, freezer doors, debris, ring phase-in, spins,
strobe, cubicle slams, dominance switches, gravity flip, tumbling furniture, inward collapse,
reset and the broken opening state all occurred as listed above. The track preview build
was also checked (all three environments shown at once). Not checked in a browser: the
world has not been rendered, so the look, draw cost and frame rate on real hardware, the
readability of the portals and the feel of the tumbling furniture still need one play
through in a browser.

VANTAGE 2.0 (checked on the dev build in the preview browser and with headless SaveManager
tests; the preview machine renders in software, so this is not a test of real-device
smoothness, shake feel or sound): SaveManager headless tests, 41 checks: fresh profile,
envelope checksum, v1 transfer with archive and story fill, start-new with old save archived,
slot save / overwrite / load / delete, `.bak` fallback for a slot and for the auto save,
newer version refused and not overwritten, quota failure rolling back, damaged old save
(`LEGACY_DAMAGED`), old save from a newer version (`NEWER_VERSION`), reset. In the browser:
a fresh origin showed no gate and booted through the splash to the title on a v2 auto save;
with a v1 save seeded and no v2 keys, the gate appeared before the splash (splash not
popped, no v2 auto save written), the choice card listed 12,345 credits / 7 of 14 vehicles /
23 races + events / 4 missions won, the progress screen showed the six steps and a percent
bar, the result screen read SAVE TRANSFERRED, and storage held only `v2.auto` (version 2,
12,345 credits, `migrated.from` 1) and the archived old save; CONTINUE closed the gate, the
splash popped, and boot finished with 12,345 credits. With a damaged old save, the choice
card showed the problem, TRANSFER MY SAVE ended on TRANSFER FAILED with the reason, reason
code LEGACY_DAMAGED and the old save untouched; START A NEW SAVE ran the four steps to NEW
SAVE READY (5,000 credits, old save archived) and Enter on CONTINUE went on to the splash and
title. In Settings -> SAVE SLOTS: four cards; saving into an empty slot was instant; OVERWRITE
/ LOAD / DELETE each opened the confirm box and CANCEL left the slot unchanged; LOAD replaced
the live credits (777 -> 4,321) in the save, the top bar and the cards; DELETE emptied the
slot; a confirm event sent through the input manager on a focused SAVE HERE button saved
SLOT 2. After a page reload there was no gate, SLOT 2 was still listed and the card showed
LV 1. In a Time Attack run: GO set the `go` HUD flash, a barrier hit set the `impact` flash
and the speedometer kick class, hit-stop held for 70 update steps (0.055 s per hit, 35 hits),
camera trauma peaked at 0.46 and the field of view rose with speed; the speed vignette value
was 0.96 at 98% of top speed, 0.34 at 70% and 0.00 at 50%; the Impact Flash setting off kept
the flash off while GO still played its other feedback; the master limiter existed with
threshold -3 and ratio 12 on a running AudioContext. Dynamic resolution was stepped with a
controlled clock: scale 1 -> 0.85 after 2.4 s of 30 ms frames, 0.85 -> 0.95 after fast 8 ms
frames, and switching the setting off restored the base pixel ratio. Screenshots reviewed:
choice, progress, done, error (desktop and 390 px wide), the title after the gate, and the
SAVE SLOTS tab empty, confirming and filled. Not checked: the feel of hit-stop and shake on
real hardware, audible limiter and SFX-variation results by ear, real-device frame rate
with dynamic resolution, controller input on the gate, and the PLAY WITHOUT SAVING path in
a real quota failure (covered by the headless rollback test only).

`scripts/calibrate.mjs` is a developer sanity tool for checking track drivability. It is not
part of the game.
