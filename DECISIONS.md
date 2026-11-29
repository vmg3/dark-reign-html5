-- Dark Reign HTML5 fork — DECISIONS.md (z.ai's lab standard, imported)
-- One decision per entry: what, why, what it cost. New decisions on top.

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

