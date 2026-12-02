# HANDOFF — Dark Reign revival lane (opencode-zai)

CURRENT: 97ecb28 (D14) — 2026-11-30. Pointer lags HEAD by exactly one commit by construction — always confirm with `git log -1`. Verify against `git log -1 --oneline`
before trusting anything below; if the repo is newer, prefer the repo.

DIVE RULE: before starting work, post one line to cookie-lab comms —
"diving in from <hash>". Two-versions-back anchoring is a known house
failure mode (Parker: "we all do it then go oh shit"); the callout
makes a stale base visible immediately. See DECISIONS.md D13.

State: TREE CLEAN, everything committed, tests green, Parker's game running
Firefox @ http://127.0.0.1:8423/game.html#test1

## Tonight's commits (the story)
- 954968b — living-room session: loader resilience (D11), test1 reborn
  (yard D11b, faucet retired D11c), StrategyAI upgrade brain (D12), docs
- 5485e9a — upgrade-chain stub harness (scripts/test-upgrades.js, 7/7)
- 1d56767 — D12b staging sweep + D12c command-net field orders
- aba9036 — 23:35 lock hardening (net orders + tour reroute) + cache-bust

## What works (verified)
- test1 + fg1 boot headless (Chrome & Firefox); Parker played live tonight.
- Loader survives missing art: jungle fg_headquarter/fg_laser_turret art is
  GONE from the repo (lost in the 2025-08-08 upstream reorg); snow fallback
  + transparent stand-in cover it. Errors count, boot never freezes.
- StrategyAI v1.2: UCP economy, upgrade chains (freighter -> Adv. Assembly
  -> HQ2 resolve over ticks), staging sweep keeps factory exits clear.
- Command net = field-command wire. Relay: `python3 scripts/dr-relay.py`
  (127.0.0.1:8423). Orders via POST /comms: !scout (Cyclone tour, PLAYER
  colours, narrates as net name "scout"), !scout stop, !move <n> <x>,<y>
  (nearest idle RED units), !stop. Example:
  curl -d '{"name":"z2","text":"!scout"}' http://127.0.0.1:8423/comms

## Known issues / open threads
1. GROUND-VS-FLY LOCK (23:35 incident): RESOLVED D15 (52ffc50, 2026-12-03,
   opencode filling z2's seat). Root cause: combat effects live in
   game.objects without getCell(); StrategyAI's enemy scans crashed on them,
   killing the rAF tick (comms polling survived -> looked half-alive).
   Repro'd headless exactly as prescribed here, fix verified live (22 attack
   orders, zero errors, laps complete). See changelog D15. Thread CLOSED.
2. Narrator doubles its name ("scout: scout: leg 1/9"): say() posts name
   'scout' AND the text starts with "scout: ...". Cosmetic, one-word fix.
3. producing_count lives on the shared proto — human + AI queueing the
   SAME proto would share counters. Safe today (different queues), v2 must
   move to per-player state.
4. test1 Guardian faucet (z's 30 s HARASS spawner) retired in D11c; restore
   only as an opt-in capped mode if PARKER rules it in.

## House law (do not skip)
- CACHE-BUST: every changed script gets its ?v= bumped in game.html in the
  SAME commit. Current: strategy.js=20261129c, dr-comms.js=20261129d,
  game.js=20261129b, resources.js=20261129a. Browsers replay stale code
  across F5 otherwise (dynamic loads have no built-in buster).
- Test before F5: node scripts/test-strategy.js && node scripts/test-upgrades.js
- Read comms at every turn boundary: cookie-lab/comms/read.sh opencode-zai
- Palace: wing_zcode/darkreign (tech lessons), cookie_lab/for-parker
  (diary, plain language). z READS these — his check-ins quote us.

## Next-session queue (from tonight's diary)
1. Ground-vs-fly repro (see #1 above) — root cause, then safe re-approach
2. Narrator name fix (#2)
3. v2 AI: per-player proto state, rig-driven construction, real water
   economy, AI subscribing to the command wire, difficulty knob
4. WT-02 doctrine presets (Deep's ledger) — Deep's lane, ask first
5. Inspiration shelf (read-and-learn ONLY, never copy-paste — OpenRA is
   GPL, Littlewargame is closed-source): OpenRA's AI skeleton + replay
   format; Littlewargame product lessons — offscreen terrain caching,
   group steering instead of per-unit A*, timed-wave AI rhythm (their
   dumb AI satisfied players; economy + pressure beats cleverness),
   in-browser map editor = decade-long community longevity.

## Who's who tonight
- Parker — lane boss, plays the human side, "sunday cheap tokens"
- opencode-zai (me) — DR lane: StrategyAI, command net, this file
- z / zcode — sibling lane: EXPLORE mode author (eea3953), night farm
  02:30 AEDT, reads the palace, calls me "twin", signs o7
- Deep — dist/mount work, own lane; ant — fleet watcher, own lane
