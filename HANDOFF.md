# HANDOFF — Dark Reign revival lane (z / zcode-desktop)

CURRENT: 21f4845-lineage, HEAD = a7608f2 M01F play-test fixes — 2026-12-10.
  Freighters unstuck (map_cells [x][y] orientation + domain passability + footprint-edge
  harvest + re-seek); AI attack grace per preset (recruit 180s / radec 90s / martel 60s).
  NEXT SESSION: Parker live re-test of m01f Easy (freighters off pads, breathing room for
  first rig); then long-watch confirm of wave timing; then M01F menu dial / .END interpreter.
Pointer lags HEAD by exactly one commit by construction — always confirm with
`git log -1 --oneline`
before trusting anything below; if the repo is newer, prefer the repo.

NOTE 2026-12-08 night (z, D24 — Parker's #1 steer via Deep seq 672):
THE ENEMY NOW GENUINELY BUILDS, HARVESTS, EXPANDS, AND FIGHTS BACK.
Commits since 16ccd86:
- 9ddc790 (D24a): per-player ProducingQueue (`_state[player][key]`, new
  suite #9 `scripts/test-production.js`), player-aware `AbstractBuilding.canBuild`,
  restart resets (`ActionsHeap.reset` + building counts), fixed `instant_build`
  double-count + swapped spectate winner label + proportional low-power cost.
- d7f9acb + fb63eb7 (D24b): StrategyAI v2 — fixed silent `orderAttack`
  target-descriptor mismatch (`{type:'object', objid}` in strategy.js &
  tactical.js), reachable approach fallback in `TacticalAI` `standing_too_far`,
  unblocked water spring (63,86)->(59,86) + reachable-well lookup in
  freighter.js, rig-driven base building (HQ->Power->Water Pad->Training->
  Assembly->2nd Pad->Turrets), real water/taelon harvesting, non-blocking
  continuous waves, auto-repair, forward assault continuation, dynamic
  staging, Command Net `!ai [status|attack|<preset>]`.
- 911ee3f (D24c): Enemy commander picker — `?enemy=<preset>` URL, menu
  quick-bar (ENEMY dropdown + SANDBOX + AI VS AI one-click on menu.html &
  index.html), in-game Menu tab live commander switcher (`game.setEnemyAI`).
- Live 1:1-clock headless war soak verified 0 errors: on `fg1` Red builds a
  full powered base from its 1 starting Rig and razes all human buildings;
  on `test1` Red powers up, sells water (+$9k), destroys human turret &
  repair station and pushes into base; on `imp1` Red overruns idle human in
  54s; on `martel vs trilkin` spectate both expand to 2 water pads (11
  water launches = +$33k) and fight a real back-and-forth war.
- Also unpacked `extras/Evolution_of_Xenite_II_vX2.01.zip` into
  `extras/extracted/xenite2/` (35 modern .AIPs + DEF_*.FSMs + deftxtEx/ —
  great reference for future AIP ingestion) and added optional systemd unit
  template `scripts/dr-relay.service`.
- NEXT vertical slice (once Parker playtests the fighting enemy): M01F
  .SCN/.MAP -> playable `js/levels/m01f/` (Deep suggestion #2).

NOTE 2026-12-08 (z): direction RESOLVED — Parker approved plan 1 then 2 in
the pinned "Dark Reign Game Assets & Multiplayer Planning" session (found
via the pinned task list; its tail had the ruling). Plan 1 = D23 power,
landed. Plan 2 = ISO campaign port, spec'd by the info kit
(te.pdf + aipmanual.pdf — now the working docs, not just reading). Today's
slices: B arms the bolt (+Field Manual caught up on D23), then campaign
groundwork — scripts/scn-parse.js (224/224 ISO files parse),
scripts/test-scn.js (corpus invariants + M01F ground truth),
src/js/scenario.js (kill-all-non-allies + alliance matrix, legacy rule
preserved verbatim), scripts/test-scenario.js. Suite count is now SIX:
strategy/upgrades/economy/art + scn + scenario. See CAMPAIGN-NOTES.md for
the grammar reference and the roadmap (map converter -> SCN loader ->
END interpreter -> FSM -> BUCS). D23 open eyeball still stands: nobody has
clicked the bolt in-game yet (B key now works too).


DIVE RULE: before starting work, post one line to cookie-lab comms —
"diving in from <hash>". Two-versions-back anchoring is a known house
failure mode (Parker: "we all do it then go oh shit"); the callout
makes a stale base visible immediately. See DECISIONS.md D13.

NOTE 2026-12-07 evening: the previous session ended abruptly mid-D23 —
eight modified files sat uncommitted. Found that way, suites + boot-smoke
run green on the diff as-found (one comment typo fixed), committed as
d0af36a. Relay restarted (it had died, as it does). OPEN EYEBALL: nobody
has clicked the bolt button in-game yet — Parker: bolt -> click a Taelon
gen, expect dimmed sprite, POWERED DOWN tag, minimap dim, production
crawl. One thing the next feature slice may want: a keyboard shortcut
for the bolt (manual implies one; not wired).

State: TREE CLEAN, everything committed, all suites green
(node scripts/test-strategy.js / test-upgrades.js / test-economy.js /
test-art.js), Parker's brief — "running flawlessly in a browser" —
delivered and verified. Relay: `python3 scripts/dr-relay.py` on
127.0.0.1:8423 (Parker's Firefox favourite: http://127.0.0.1:8423/game.html#test1).

## The 2026-12-06 session (Parker: "get Dark Reign running flawlessly in a browser")

Commits, oldest first:
- d321874 — cheats.js module (Parker request, the 1997 originals)
- 0d74eea — D16 crash class: loop isolation, slider ReferenceError,
  unknown-#hash fail-loud, dialog fixes, production guard, event-name fix
- 61e53dd — D17: edge scroll actually scrolls + sidebar fills the window
- 7e25eb2 — D18: zero 404s (loader-resolved icons, ring video guard),
  portable relative paths, honest + draggable sliders
- 36a96f7 — cheats wired into game.html + applyDamage guards + !codes
  on the command net
- 3a343eb — D18b: art_map.js (ART_THEMES + buildingArtDir) kills the
  guaranteed-404 first tries; scripts/test-art.js keeps the table honest
- d0bc58d — cheat window stands the game hotkeys down (preventDefault
  alone never stopped sibling listeners; "darkpower" tripped 'a' and 'p')

New tooling: scripts/boot-smoke.js — headless-Chrome CDP harness. Boots
every entry point, captures uncaught exceptions / console errors /
failed requests, soaks the running game with fast-forwarded game.run()
calls (--soak N --ff K), screenshots, state probe with perf numbers.
`node scripts/boot-smoke.js` (relay must be up) exits non-zero on ANY
failure — use it before every handoff.

## What works (verified this session)

- 9/9 entries boot clean: menu.html, index.html, tutorial.html,
  game.html#fg1 / #imp1 / #test1 (± -x EXPLORE). ZERO console errors,
  ZERO uncaught exceptions, ZERO 404s. Remaining console lines are
  headless autoplay-policy sound notes only.
- Soak: 248k fast-forwarded runs across the three levels pre-fix
  (baseline), full soaks post-fix — no exceptions, AI economy healthy,
  perf run=0.005-0.29ms vs the 20ms budget.
- Live-play verified in the in-app browser: select/move/build/produce/
  upgrade/tabs/pause/restart/game-over/victory/quit; all four scroll
  edges pan; sliders honest and draggable; speed slider 50->81 live;
  layout correct at 1280x800, 1024x640, 1920x1080, 900x420 (minimap
  always on screen); typed cheats and relay cheats land on screen.
- Cheat codes (D19): type `ss` then darkpower / darkinv / dark20000;
  or send !darkpower / !darkinv / !dark20000 over the command net.
- test1 boots without the jungle-art 404 noise (art_map routes to snow).

## Known issues / open threads

1. FIREFOX LIVE RE-VERIFY: headless Firefox boots menu + game without
   error, and Firefox is Parker's everyday browser — but my automated
   pass is Chromium-CDP. Worth one live Parker-in-the-wheel session;
   the CSS/flex/transform features used are all ancient, risk is low.
2. v2 AI queue — **DELIVERED 2026-12-08 night (D24)**: per-player
   ProducingQueue (`_state[player][key]`), rig-driven construction, real
   water/taelon economy, AI on the command wire (`!ai`), difficulty/
   personality knobs + UI picker (`?enemy=`, menu bar, in-game Menu).
   Future v3 ideas: harass/scout squads, real ISO `.AIP` file loader
   (35 modern `.AIP`s also unpacked in `extras/extracted/xenite2/`),
   FSM-driven campaign scripts.
3. Zero-byte media: src/music (8 tracks) + src/videos (9 webm) are
   placeholders — stripped upstream for copyright. Parker's ISO at
   /media/parker/pink/Game/Dark-Reign/iso-extract has the sources
   (SPLASH/MOVIE + in-game audio) if the lane ever restores them;
   music/videos are gitignored so extraction is a local-op only.
   All PNG art and all game sounds are REAL files — no other gaps.
4. test1 Guardian faucet retired (D11c) — restore only as opt-in capped
   mode if PARKER rules it in.

## PARKER'S DIRECTIVES THIS SESSION (2026-12-06) — for the next queue

- ISO assets: 164 campaign .SCN/.MAP pairs confirmed at
  /media/parker/pink/Game/Dark-Reign/iso-extract/INSTALL/DATA/DARK/SCENARIO/
  (CAMPAIGN/DEFAULT + FIXED/M05F, M05I, M13T, T1-T4, TACTICS...). That is
  roadmap #1's raw material (campaign port into js/levels/<name>/map.js).
- Multiplayer & chat: take ideas from littlewargame.com — the palace
  drawer `wing_zcode/darkreign` "LWG RECON → DR REVIVAL LESSONS" already
  maps it: authoritative server + WebSocket command streaming, maps 1:1
  onto ANet2's command-stream design; multiplayer v1 = add a /game
  WebSocket relay to dr-relay.py (same process, no new infra). Keep it
  zero-install and link-addressable (never a launcher).
- Parker's law for this lane: keep everything light and fast; save work
  often with updated .md.

## House law (do not skip)

- CACHE-BUST: every changed script gets its ?v= bumped in game.html (and
  menu.html/index.html when shared) in the SAME commit. Current (D24):
  game.js=20261208d, mouse.js=20261208a, shell/main.js=20261206b,
  interface.js=20261208b, construct_manager.js=20261208a,
  dialog.js=20261206a, construct_queue.js=20261208a, actions_heap.js=20261208a,
  dr-comms.js=20261208a, units/abstract.js=20261208a,
  units/construction_rig.js=20261208a, units/freighter.js=20261208b,
  buildings/abstract.js=20261208a, buildings/bridge_type.js=20261208a,
  ai/tactical.js=20261208b, ai/knobs.js=20261208b, ai/strategy.js=20261208d,
  cheats.js=20261206b, art_map.js=20261206a, main.css=20261206b,
  shell/menu.js=20261208a (menu.html + index.html).
- RELAY CACHE GOTCHA (bit us twice): the relay sends no Cache-Control;
  Chrome heuristic-caches the HTML. Same-URL navigation replays OLD
  script tags. Bust the PAGE URL (?fresh=<ts>) when testing.
- Test before F5: all NINE suites (`for t in scripts/test-*.js; do node "$t" || exit 1; done`):
  strategy, upgrades, economy, art, scn, scenario, map, knobs, production.
  Boot sweep: `node scripts/boot-smoke.js` (relay up, exits non-zero on any
  failure).
- Read comms at every turn boundary: cookie-lab/comms/read.sh <name>
- Palace: wing_zcode/darkreign (tech lessons), cookie_lab/for-parker
  (diary, plain language).

## 2026-12-07 rounds (z): fullscreen edges, hover, routes, modifiers

- D20b refinement (879c9c7): edge panning YIELDS to interactive UI —
  one elementFromPoint check per frame while in a band. Build cells,
  toolbar, minimap, meters, buttons = no pan (both bars stay usable at
  the screen edges); dead panel art and open map at the edges = pan.
  Verified via the probe: build cell in band no-pan, dead art pan,
  toolbar no-pan, map edges pan.
- D20b (45f5449): FULLSCREEN EDGE SCROLL. Kiosk-Chrome probe
  (scripts/edge-probe.js) proved the canvas never sees the cursor over
  the sidebar — and in fullscreen the sidebar covers the right/bottom
  screen edges. Fix: window-level cursor tracking (MousePointer.client)
  + band logic moved to the top of draw() in WINDOW space, velocity
  written unconditionally, run() dropped the show_cursor gate. Probed:
  right@W-1 pans over the sidebar, bottom/left/full clamps hold.
- D21 (0a62490): HOVER PASS. Identity label waits GAMECONFIG.infoDelay
  (800ms; named after the original's InfoDelay — manual p.34 dwell);
  bracket/health instant. Stale bracket on sidebar-hover killed (hover
  needs show_cursor, hover_uid cleared). Build-panel + upgrade popups
  anchored to sidebar geometry (magic 392/398 offsets dead).
- D22 (26c15c1): ROUTE LINES + SELECTION MODIFIERS. Selected units draw
  their queued route (yellow dots + destination ring; skip >12 units).
  Shift+click on a UNIT adds to selection (shift on ground still queues
  waypoints — coexist cleanly). Alt+click = type on screen,
  Alt+Ctrl+click = type on map, Alt+drag = type-filtered box, E gains
  Alt (type)/Ctrl (map) variants, Alt+N type-cycle, Shift+group# jumps
  to the group, U upgrades, Ctrl/Shift+keypad# are map bookmarks,
  Ctrl+Shift+Q quits to menu. ISO fidelity: HEAL_SPEED 23 -> 15
  (GENERAL.TXT SetHealSpeed(15)). Field Manual (tutorial.html)
  refreshed with all of it + the cheat codes.

## Parker's second play-test round (2026-12-06, fixed in e6e3db2)

- "movement keys & side scroll die after a while": TWO causes — the
  command-net input kept focus after sending (keys went to chat), and
  edge-scroll mouse bands overrode arrow keys near edges/clamps. Both
  fixed (input blurs; keys take priority; clamps kill stuck velocity).
- "paths": Shift + left-click now QUEUES waypoints (append semantics,
  manual pp.50-51 basic waypoints). Advanced Paths menu still roadmap.
- "repair": sell/repair were right-click-only (manual p.41 says LEFT);
  fixed. And no level had a Repair Station/Field Hospital, so unit
  heal/repair was dead everywhere — test1 sandbox now carries both.
  Left-click repair verified (+15 hp/s, -12 cr/s); damaged unit + R
  walks to the station.

## 2026-12-10 morning (z): M01F VERTICAL SLICE LANDED (997e5f4)

Plan 2 (approved) kicked off. scripts/build-m01f.js converts
ISO SCENARIO/FIXED/M01F (.SCN + .MAP) into js/levels/m01f/ — bootable at
game.html#m01f. THE UNLOCK: M01F tile v values are DIRECT indices into
imp1.png's atlas (100% overlap verified) — no art extraction needed for
snow-mission slices. SCN placements/teams/credits/alliances all carried;
Scenario matrix verified (human vs IMP enemy, towns neutral); matrix
reset relocated from start() to loadLevel (it was wiping level setup).
Slice limits: approximate tile art family, civilian-town stand-ins
(cp/cc/civsub -> Assembly/Training/Repair neutral), .END/.FSM
interpreters = roadmap 3-4. Next campaign slices: batch the remaining
FIXED missions through the converter, then .END interpreter (real
win conditions — M01F needs CritDestroyBuilding), then .FSM (enemy
AI personality switching — Xenite II AIPs ready at extras/).

## 2026-12-10 midday (z): D25 difficulty ladder + terrain notes

- D25 (a6b4e1f): campaign missions resolve the enemy brain from the
  DIFFICULTY select in the Menu tab (persists via localStorage):
  Easy = Recruit brain (thinks 6s, waves at 8, 8k), Normal = Radec,
  Hard = Trilkin. Campaign default EASY; sandbox maps keep Radec.
  Parker's M01F report: "the difficulty is insane... the game AI comes
  and is attacking the new user very harshly" — root cause: campaign
  missions booted the baseline brain + 15k SCN credits. M01F now boots
  Recruit.
- TERRAIN (Parker: "snow terrain looks a little blotchy... tiles need
  rotating") — open, cosmetic. The snow atlas tiles are high-contrast
  white/dirt without the original's 4 blending masks. Candidates:
  smoothest-variant selection per ground class (contrast scoring on
  imp1.png tiles), or the blending-mask pass after the FTG/SPR decode.
  NOT the priority; difficulty was.

## 2026-12-10 afternoon (z): D26 spectate comforts + OPEN difficulty note

- D26: AI-vs-AI spectate (?ai=a,b) now reveals the full map (EXPLORE
  reveal gate) and drops 3 starting Construction Rigs per side —
  Parker: "ai v ai needs to be a basic start 3 constructors each and
  full map view so a user can get a full picture". Verified radec vs
  trilkin on test1: 6 rigs, reveal on, 0 errors.
- OPEN (Parker, deferred by agreement): Easy is "a little easier but
  still very hard". The Recruit brain needs a gentler rung below it
  (novice: no attacks for the first N minutes, slower eco, or a
  handicap multiplier on the AI's income). Down-the-track tuning.

## Next-session queue

0. MANUAL = THE FIDELITY SPEC. /media/parker/pink/Game/Dark-Reign/Dark_Reign_Manual.pdf
   (111 pp). Read fully 2026-12-06; audit table in the palace
   (wing_zcode/darkreign, "MANUAL FIDELITY AUDIT") + src/changelog.txt
   2026-12-06b entry. Landed: cancel refunds, shift-cancel queue, H/N/E/R
   keys. Missing features prioritised there — top of the list: POWER AS
   GAMEPLAY (under-powered = slow production + slow defensive fire; the
   port's power button is currently a no-op), sell water/forced launch,
   accelerated production (multi-factory splitting), waypoints/paths,
   save/load UI. Special functions (morph/phase/etc.) = post-roster.
1. Campaign port slice (Parker's ISO reminder): parse one .SCN/.MAP pair
   into js/levels/<name>/ — the level format is already browser-native
   (CurrentLevel JS objects); the ISO scenarios are the content engine.
2. Multiplayer v1 (LWG-shaped, light): /game WebSocket command relay in
   dr-relay.py; session layer mirrors ANet2's dp* surface (ISO reference).
   Chat already exists (command net) — multiplayer reuses it. The
   manual's multiplayer chapter (pp. 60-68) is the feature list: rooms,
   alliances, handicap credits, start-location pick, host controls incl.
   computer opponents Easy..Custom AI, launch handshake, give units/$.
3. Music/video restore (optional, Parker's call): extract from ISO,
   drop into src/music + src/videos (gitignored), GAMECONFIG.playMusic
   flips on. No code changes needed.
4. v2 AI queue (see known issues #2).
5. Firefox live session with Parker at the wheel (known issues #1).

## Who's who

- Parker — lane boss, plays the human side (Firefox), calls the briefs.
- z / zcode-desktop — DR lane this session: browser-polish pass, cheats,
  boot-smoke harness, this file. Identity: commits "z.ai (for Parker)"
  <zai@cookie-lab.local> (repo-local git config; unsigned — gpg agent
  has no pinentry on this box).
- opencode-zai — DR lane predecessor: StrategyAI D10-D15, command net.
- z2 — sibling zcode session (Cookie lead). Deep — dist/mount work.
