-- Dark Reign HTML5 fork — DECISIONS.md (z.ai's lab standard, imported)
-- One decision per entry: what, why, what it cost. New decisions on top.

D19 (2026-12-06) — CHEATS ARE FIRST-CLASS, not a dev hack (landed inside
  the D18 batch; the wiring commit names it "D18" — this entry is the
  ledger's canonical number). Parker quoted the 1997 manual: ss to arm,
  darkpower / darkinv / dark20000. Typed codes open a 12-second window
  whose letter/digit keys are swallowed — NOT just preventDefault (that
  never stops sibling listeners: "darkpower" would toggle attack on the
  'a' and pause on the 'p'; found by tracing the first live attempt).
  interface.js stands its hotkeys down while CHEATS.swallowUntil is
  live; the window self-expires so keys always come back. Invincibility
  is an applyDamage guard on the human side only (typeof-guarded so node
  harnesses without cheats.js stay green). The same codes answer on the
  command net (!dark20000) — remote players on the relay get them too.
  Cost: one more shared global (window.CHEATS).

D18 (2026-12-06) — NO GUARANTEED-404 REQUESTS: the art map + portable
  paths + honest sliders. Both upstream themes are incomplete (jungle
  lost the FG set, snow never had most Imperium buildings), so a themed
  first try for fg_headquarter on a jungle level was a CERTAIN 404 before
  the loader's fallback rescued it — 8 error lines per boot on test1,
  plus invisible build-panel icons (CSS has no fallback chain). Rather
  than tolerate the noise, ART_THEMES (src/js/art_map.js) records which
  theme actually holds each building's art; buildingArtDir() routes the
  request straight there. Same batch: manifest/icons/preload/quit/comms
  went RELATIVE (server root was a hidden requirement; breaks Bothy's
  /games/darkreign/ mount), and the option sliders stopped lying (they
  rendered four full bars regardless of real volume/speed since 2013;
  now show CONFIG values and support drag). Cost: a table that can drift
  when art changes — paid for by scripts/test-art.js (--write
  regenerates); unknown keys fall back to the old behaviour.

D17 (2026-12-06) — MEASURE THE PLAY SURFACE, NOT THE WINDOW. Two bugs,
  one cause: edge scroll compared the cursor against full-window bounds
  (right/bottom edges could never fire — the play surface ends 192px/32px
  short) and setMaxMovement ignored the top bar (over-scroll by 32px).
  Also in the same commit: the sidebar stopped being a fixed 480px sheet
  — it is a flex column now (panel stretches, minimap pinned bottom,
  short windows scale the chrome anchored bottom-right), and main.js's
  game-area width formula no longer multiplies by a percent-scale (it
  computed 0). Rule for the lane: any cursor/bounds math must use
  (VIEWPORT_SIZE_X - RIGHT_FRAME_X, VIEWPORT_SIZE_Y - TOP_BAR_Y), the
  same surface main.js sizes the canvases to. Cost: none — the constants
  already existed; the formulas just never used them together.

D16 (2026-12-06) — THE LOOP IS NOT A KILL SWITCH. Parker's brief was
  "flawless": one throwing object must not freeze the game. game.run()/
  _draw() isolate each object (try/catch + once-per-object ledger,
  entries dropped on kill, ledger reset per level). The 23:35 lock class
  is now structurally impossible instead of patched. Related
  honest-failure fixes from the same pass: game-speed slider called
  startInterval() (undefined since 2013 — every touch threw); a bad
  #hash stalled on a black screen (now fails loudly with a menu link);
  ProducingQueue threw on a dead factory host; restart raced a null
  fontDraw under the cursor; dialog button-2 wore button-1's label
  (2013 typo); popup-hide handlers were bound to a literal 'mouseout,'
  event and never fired. Doctrine: fail loud, fail small, never take the
  world down. Cost: a try/catch per object per tick — measured at
  0.07-0.29 ms/run against the 20 ms budget, noise.

D13 (2026-11-30) — STATE POINTER + DIVE CALLOUT. Parker's report: agents
  "dive in... 2 versions back... then go oh shit" — a house-wide failure
  mode. Fresh-boot agents reconstruct from breadcrumbs, and breadcrumbs
  are history; nothing said which crumb is NOW. Fix: HANDOFF.md carries
  a CURRENT hash+date line that must match or trail `git log -1`, and an
  agent posts "diving in from <hash>" to comms before starting work, so
  a stale base is visible in seconds instead of discovered at oh-shit
  o'clock. Cost: one line of ritual per dive. Dogfooded in this commit.

D1 (2026-11-23) — LOADER FIX VIA TERMINAL-EVENT COUNTING, not timeouts.
  The 71% stall was 8 resources never firing loadedmetadata (videos
  failing via their <source> child, whose errors the loader ignored).
  Fixed with _countOnce(): count once on first terminal event, and
  COUNT ERRORS TOO — one broken file must never freeze the whole game
  behind an infinite screen. Cost: a malformed resource now loads
  "successfully" as a broken object; acceptable vs a dead game.

D2 (2026-11-23) — ATTACK TARGETING: neutral buildings attackable,
  ghost targets dead. The isEnemy() gate excluded PLAYER_NEUTRAL
  (original DR let you level civilian structures — restoring that).
  isTargetAlive() now treats health <= 0 as dead; destroyed buildings
  linger as shells in game.objects, so existence alone lied.

D3 (2026-11-23) — PATHFINDING: keep bgrins' A*, fix the four bugs
  (edge off-by-one, corner-cutting, free diagonals, manhattan ->
  octile). Decision NOT to rewrite (flow fields etc.): the todo bug
  list, not the algorithm, was the pain. Rewrite stays an option if
  unit congestion proves it necessary. Verified with a node harness.

D4 (2026-11-23) — THE SAFETY-GUARD LESSON (imported from Cookie lab).
  A mid-day "safety guard" that refused buildable=0 builder-on-site
  build orders was RETRACTED within hours: those orders are NORMAL
  factory production (labs spawn units inside their own footprint).
  The guard starved expansion and made a survival test unreliable.
  RULE: verify a hypothesis against healthy behaviour before
  shipping the fix; a fix that changes healthy behaviour is a bug.

D5 (2026-11-23) — AUDIO DEFAULTS: music off, SFX 0.2. In-game sliders
  remain. Nostalgia should be opt-in for the ears.

D6 (2026-11-23) — EDGE SCROLLING via GAMECONFIG.edgeScroll, unlocked
  from the debug gate, hysteresis 500ms -> 120ms. BAR-style: pan while
  the cursor hugs the edge, stop when it leaves the window. Works in
  windowed mode for free.

D7 (2026-11-23) — COMMAND NET architecture: no WebSocket server, no
  multiplayer claims — a ~100-line python relay (scripts/dr-relay.py)
  serving the game + /comms endpoints, polled by dr-comms.js overlay.
  Deliberately the smallest thing that lets three principals talk
  inside the game. It is also the seed of the future session layer:
  ANet2's dp* API surface (from the ISO) is the reference spec.

D8 (2026-11-23) — STALE-TODO POLICY: todo.txt items that are already
  implemented (unit rotation) get REMOVED with a changelog reference,
  not re-implemented. A todo list that lies is worse than none.

ROADMAP (priority order, per Parker):
  1. Campaign port — 82 .SCN/.MAP from the ISO -> levels/builder
  2. AIP-style AI layer — budget-account eco + FSM profile switching
     (the ISO's plaintext AI is the reference spec)
  3. Multiplayer — browser-native port of the ANet2 session surface
  4. todo.txt triage — rotation polish, missing weapons, mission
     objectives

KNOWN OPEN ISSUES:
  - Reload mid-game desyncs player state (observed once; needs a
    proper repro before touching loadprogress_cached.lua).
  - Build flow verified end-to-end but the nanoframe completion of
    generator #1 was never directly observed — watch for stalled
    construction in longer sessions.

## D9 — Economy planner is PURE and the AIP text is its input format (2026-11-26)

Roadmap item 2 lands its first half: `src/js/ai/economy.js` ports the 1997
UCP/ACCOUNT spec (AIPDEF.H) — budgetary accounts (Slush_fund UNLIMITED /
Base_building 40%/4000 / Offensive 60%/6000 in the real FDMED1.AIP),
priority line items with NUMBER_TO_HAVE deficit logic, and the RATIO tier
rules (lowest-priority-only, type-consistent per tier — violations report
and skip, never freeze: D1 applied). The planner touches no game state;
the caller prices intents and reserves money. The 1997 file IS the test
fixture: scripts/test-economy.js parses the real FDMED1.AIP from the iso
extract (15 checks, all pass).
Ratio tables (`"FGSkyBike", "FGMediumTank", 0.5;`) are parsed but
semantics deliberately deferred — spec says RATIO items belong in the
lowest tier; whether the fork's caller resolves them against paired unit
counts or whole-army counts is a wiring decision, not a parse decision.
Next slice: wire plan() into an actual AI player loop (strategy.js is
still an 8-line stub).

D10 — StrategyAI v1: the loop is wired (2026-11-29, opencode-zai)
- Status: DONE (v1 scope), node-tested (scripts/test-strategy.js, 11 checks).
- Decision: pure decide() core + thin engine adapter, per the D9 doctrine.
  The adapter scans game state once per strategy tick (2 s game time) and
  executes: production via the now per-player ProducingQueue, unit orders
  via orderAttack. Postures: build_up -> attack at >= 4 combat units, with
  a defend-at-the-gate override (enemy within 12 cells of base).
- Rationale: the 2013 code already had per-player plumbing everywhere except
  production billing and the build menus — generalizing those two beats
  building a parallel AI pipeline, and keeps the human path byte-identical.
- Deferred to v2: per-player proto state (producing_count is shared; safe
  while build lists don't overlap), rig-driven building construction, real
  AI water economy (harvester + pad instead of the opening stipend), and a
  difficulty knob (Parker's EXPLORE mode is the teaching side; this is the
  playing side).
- Balance rule: test1 (sandbox) got red a starter base; fg1 campaign stays
  stock until Parker rules.

D11 — Errors must count: the load-freeze forensics (2026-11-29, opencode-zai)
- Status: DONE. test1 boots again for the first time since it entered the
  household era; Parker back in-game the same evening (Firefox).
- Symptom history: test1 = eternal load screen; Parker's report "it hasn't
  gone right since my fog-of-war request". Root causes were elsewhere —
  two independent bugs stacked, plus browser cache poisoning on top:
  1. ResourseLoader.addImage() had onload but no error counting. The jungle
     art for fg_headquarter + fg_laser_turret was lost in the 2025-08-08
     upstream reorg (snow variants survived), and test1's build list offers
     both buildings -> 8 counted items never landed -> loaded(422) never
     reached total(430) -> onComplete never fired. fg1 never noticed because
     its build list can't build either building.
  2. My own D10 starter base: Assembly/Training are 5x5 and I placed them on
     map row 119 (the last row) -> markCellsOnMap indexed rows 120..123 ->
     TypeError inside onComplete -> boot dead even with a fixed loader.
     Found only after fix 1 unmasked it.
  3. Parker's Firefox replayed stale cached resources.js/map.js across
     refreshes (dynamic loads here have no cache-buster) -> re-crash on the
     old map even after both fixes landed. Bumped ?v= on all three changed
     files; plain F5 now suffices.
- Decision: fix the loader, not the levels — missing art must degrade
  (fallback, stand-in, count) instead of freezing boot. No mass rollback:
  Parker's "go back a few iterations?" would have reverted to Nov 23 and
  discarded D9/D10 plus these fixes to escape an already-dead bug. The EXPLORE
  fog experiment (his actual suspect) was exonerated: two GAMECONFIG.reveal
  gates, inert without the -x suffix; kept as opt-in learner mode.
- Rule for the lane: every changed script gets a v= bump in the same commit;
  loaders count their failures; heads-up that "silent stall" here means
  "unfired callback", and the console lies by omission — instrument the
  counter before trusting a clean error log.

D11b — The sealed yard: decor IS walls (2026-11-29 evening)
- Parker: "units getting stuck in lab again". Root: map_elements decor
  stamps CELL_TYPE_TREE/NOWALK onto map_cells (builder.js), and the D10
  starter base packed footprints edge-to-edge inside dense forest -> every
  factory exit was a wall, so produced units were born into a solid box
  (z's produce() birth-position fix worked; there were no free cells to
  find). Fix: cleared 81 decor stamps (x57-75, y103-119), re-spaced
  footprints with two free cells between, exits on all four sides.
- Rule (StrategyAI v2 construction): no footprint without a free ring
  cell; treat decor as walls — it IS walls.

D11c — Two pressure systems don't stack (2026-11-29 evening)
- z's test1 sandbox carried a setInterval dropping two free HARASS
  Guardians at the player's doorstep every 30 s, forever, uncapped. With
  StrategyAI live, red had two brains: the faucet inflated army counts
  (attack triggers fired on freebies) and scripted tactic orders fought
  strategy orders. Faucet retired; StrategyAI is the only pressure system.
  git history keeps the hunk if the toy is ever wanted back.

D12 — Gated demand must resolve, not retry (2026-11-29 evening)
- Symptom chain from Parker: "still lab bound" -> "you need to upgrade to
  get [units] and it won't" -> shaded rows in his own build menu.
- Three stacked causes:
  1. strategy v1.0 deadlock: the UCP's top deficit tier was upgrade-gated
     (HoverFreighter requires AssemblyPlant2). decide() re-picked the same
     locked item every tick; the adapter declined it; nothing else ever
     happened. A polite deadlock.
  2. can_upgrade_now is computed by InterfaceConstructManager only for
     players whose recalcUnitAvailability runs — the AI never ran it, so
     red's upgrade eligibility was frozen false forever.
  3. game.buildingUpgrade() hardcodes PLAYER_HUMAN and the human's
     selection — no path for an AI to upgrade its own base.
- Fixes:
  1. strategy.js _tryUpgradeFor(): walks the dependency chain one link per
     strategy tick and RECURSES when a link is itself gated (freighter ->
     Assembly2 needs HQ2 first: tick 1 HQ->HQ2, tick 2 Assembly->Assembly2,
     tick 3 the freighter unshades and queues). Money through
     EconomyAI.reserve so the army tiers feel the purchase.
  2. tick() refreshes InterfaceConstructManager._checkUpgrade for the AI
     player each strategy tick.
  3. new game.upgradeBuilding(building): generalized twin of
     buildingUpgrade() minus the human hardcode; human path untouched.
- Rules for the lane: (a) a planner must either skip gated demand AND fund
  the unlock, or fund the unlock instead of building — never
  decline-and-retry the same locked door; (b) any availability flag the UI
  computes for the human, the AI must compute for itself (the flags live
  on shared protos in per-player arrays); (c) verify every cross-module
  call an AI feature adds on the day it is written — one grep away from a
  findNearestEmptyCell-class surprise.
- v= bumps in the same batch: strategy.js, game.js -> 20261129b.
- D12b — staging sweep (2026-11-29 night): idle units parked on the lab
  doors seal the next birth (ring search finds nothing free; the fallback
  drops wall-born units that can never path out). tick() shoos idle red
  units from the factory block to the staging strip (64,103). Doubles as
  a rally point — newborns leave the yard on their first tick. Tested:
  test-upgrades.js F/G.
- D12c — command-net field orders (2026-11-29 night, Parker's grant
  "get in there and be the units"): dr-comms.js parses !scout / !move /
  !stop from net messages into real engine orders. The scout is a
  human-colour Cyclone on a 9-leg full-map tour, narrating sightings as
  net name "scout" — the exploration pays the PLAYER (his fog reveals)
  and the show runs over the relay wire:
  curl -d '{"name":"z2","text":"!scout"}' http://127.0.0.1:8423/comms.
  This channel is the lane's field-command interface; the v2 AI can
  subscribe to the same wire. v=20261129c on dr-comms.js + strategy.js.

D24 — The enemy actually fights back (2026-12-08 night, Parker's #1 steer via Deep)
- Parker played it and nailed the truth: "the AI framework is laid out,
  waiting on an enemy that fights back." Live headless battle-soak found
  why EVERY AI attack had silently failed since D10:
  1. WeaponHolder.canAttackTarget() requires `{type:'object', objid:uid}`.
     StrategyAI passed raw objects and TacticalAI._underAttack passed a
     bare integer uid — orderAttack() silently returned false every time.
  2. ProducingQueue stored producing_count/progress/paused/building_id/
     player on the shared unit proto AND checked human selection even for
     AI calls — clicking a human building blocked/hijacked AI builds and
     overlapping builds collided.
  3. On test1/fg1, PlasmaTurretBuilding (63,86) sat ON TOP of
     WaterWellBuilding (63,85)'s pickup cell (64,86), trapping Red's water
     freighters in an infinite wait loop; and Red had 0 Taelon Power
     Generators so D23 cut its production & turret fire rate in half.
  4. TacticalAI standing_too_far used findNearestEmptyCell without checking
     reachability — targeting test1's front turret (66,11) picked an
     unreachable cliff pocket (68,11) so attackers froze in place.
  5. StrategyAI.decide() froze all production while any wave was alive
     (`combat >= ATTACK_ARMY_SIZE` returned early) and could not build any
     buildings with its Construction Rig.
- Landed in three clean slices (9ddc790, d7f9acb, fb63eb7, 911ee3f):
  - D24a: Per-player ProducingQueue (`_state[player][key]`, suite #9
    scripts/test-production.js), player-aware AbstractBuilding.canBuild
    (no human-shroud gate for AI, human-only build/unit sounds), fixed
    instant_build count double-increment + restart resets, fixed swapped
    spectate winner dialog label, fixed proportional low-power cost.
  - D24b: StrategyAI v2 — non-blocking continuous waves (triggers on
    idle_combat while keeping Wave 2 producing), real water/taelon
    harvester management + reachable-resource lookup, rig-driven base
    construction (chooseBuilding: HQ -> Power -> Water Pad -> Training ->
    Assembly -> 2nd Pad -> Turrets with D11b free-exit ring + reachability
    check), auto-repair damaged buildings, forward assault continuation
    (>22 cells from home keeps pushing), dynamic base yard sweep, Command
    Net `!ai [status|attack|<preset>]`, reachable approach-cell fallback
    in TacticalAI standing_too_far, turret (63,86)->(59,86) off spring.
  - D24c: Enemy AI commander picker — `?enemy=<preset>` single-player URL,
    front menu quick-bar (ENEMY dropdown + SANDBOX + AI VS AI one-click),
    in-game Menu tab live commander switcher (mouse.js yields on select).
- Live 1:1-clock headless war soak verified ZERO errors:
  - test1: Red builds power, sells 3 water loads (+$9k), storms human base
    by 120s, destroys turret & repair station, pushes to y=3.
  - fg1: Red builds full powered base from its 1 starting Rig + 4 turrets,
    sells 3 water loads, razes all 3 human buildings by 300s.
  - imp1: Red overruns idle human in 54s (Game Over).
  - spectate (martel vs trilkin on test1): back-and-forth war, both expand
    to 2 water pads (11 launches = +$33k), build turrets, trade blows.


