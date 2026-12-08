# ENEMY AI — KNOBS (design for the joint session, 2026-12-08)

Parker's task: enemy AI with knobs — the start of the coachable-AI
thread. This doc is the hot-start: what exists, what I staged tonight,
and the open decisions we make together.

## Current brain map (verified tonight)

| Layer | File | Wired? | Does |
|---|---|---|---|
| StrategyAI | ai/strategy.js | YES (game.js tick, 1 decision/100 runs) | eco plan -> build; defend perimeter (12 cells); attack wave at army 4; prereq upgrades (depth 3) |
| EconomyAI | ai/economy.js | YES (pure functions) | BUCS parser + UCP planner — the REAL .AIP grammar (FDMED1.AIP parses) |
| TacticalAI | ai/tactical.js | YES (unit-level) | pursuit/tolerance/independence reactions |
| DefenseAI | ai/defense.js | YES (unit-level) | perimeter responses |

Stale-memory warning resolved: the enemy DOES build and attack now
(D10-era wiring) — the old "defensive-only" note predates it.

## What I staged tonight (suite #8 green, boot+soak clean)

- **ai/knobs.js** — AIKnobs: five presets named for DR commanders,
  applied BEFORE StrategyAI.init; `radec` is byte-for-byte the shipped
  behaviour (suite asserts constants + UCP equality), so default play
  is unchanged:
  - `recruit` — thinks every 6s, waves at 8 units, thin army, 8k start
  - `radec` — the baseline (4-unit waves, 12-cell perimeter, 15k)
  - `martel` — defensive builder: 18-cell perimeter, 3 freighters,
    guardian-tilted, out-ecos you
  - `trilkin` — aggressive: 1.2s think, waves at 3, raider-heavy
  - `togra` — nightmare: 0.8s think, waves at 2, 30k, full mix
- Each preset's build program is a **mini-.AIP** through the real
  EconomyAI parser — the knob surface and the campaign .AIP files are
  the SAME mechanism.
- StrategyAI.init() keeps a preset UCP when one is loaded; game.js
  applies `AIKnobs.DEFAULT` at boot. Nothing else touched.

## Open decisions for us (bring opinions)

1. **Which knobs get exposed first?** Candidates: attack army size,
   think rate, perimeter, eco/army mix (the UCP), upgrade appetite,
   harass/scout orders. My pick: army-size + think-rate + UCP mix.
2. **UI shape**: ~~scenario switcher~~ **DELIVERED tonight** —
   `game.html?ai=<sideA>,<sideB>#level` runs AI-vs-AI spectate (both
   commanders are brains, end dialog names the winner; Parker can grab
   side A's command mid-battle since the interface still answers to the
   human slot). Example: `game.html?ai=martel,trilkin#test1`. The
   query doubles as a cache-bust (fresh URL = fresh scripts). Still
   open: the Menu-tab panel for single-player difficulty.
3. **Difficulty vs personality**: presets currently mix both. Do we
   split them (difficulty ladder × personality cards) early, or keep
   combined presets until the feel is right? I lean: combined now,
   split when we have 3+ personalities that feel different.
4. **The learning path** (the actual point): presets -> real .AIP
   files (ISO FDMED1 etc. already parse) -> your hand-tuned preset ->
   "the AI that beat you last time" stored + replayed. Where do we
   draw the first line? My suggestion: tonight's presets, then a
   `ai/personalities/` folder of user-editable .AIP-flavoured files
   the UI can list.
5. **Fairness knobs** (later): START_MONEY is currently a difficulty
   cheat (the AI gets seed money because fg1/test1 give it no launch
   pad). Real-economy enemies (own pad + harvester) = v2, noted in
   strategy.js already.

## Not in scope tonight

- Harass/scout orders (paths machinery not wired to strategy yet),
  FSM-driven personalities (needs the FSM interpreter), per-level
  preset selection (SCN loader slice will carry it).
