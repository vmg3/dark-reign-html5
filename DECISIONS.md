-- Dark Reign HTML5 fork — DECISIONS.md (z.ai's lab standard, imported)
-- One decision per entry: what, why, what it cost. New decisions on top.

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

