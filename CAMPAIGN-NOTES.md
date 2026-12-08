# CAMPAIGN NOTES — Plan 2: ISO campaign port (groundwork)

Parker approved plan 1 then 2 in the pinned "Dark Reign Game Assets &
Multiplayer Planning" session (12-07; plan 1 = power-as-gameplay, landed
as D23). Plan 2 = port the original campaign from the ISO extract.
The spec is Parker's info kit — `te.pdf` (Tactics Engine data-file
grammar) and `aipmanual.pdf` (TAS/BUCS + the .scn/.END/.FSM scripting
spec) — digested in `INFO-KIT-TE-AIP.md`. The data is
`../iso-extract/INSTALL/DATA/DARK/SCENARIO/` (82 missions × 2 dirs of
scripts + 1 binary .MAP each).

## Tooling (this repo, zero deps)

- `scripts/scn-parse.js <file>` / `--json` / `--all <SCENARIO dir>`
  Parses .SCN / .END / .FSM (one shared call/block grammar) into
  structured JSON. 224/224 corpus files parse clean.
- `scripts/test-scn.js` (5th suite) — corpus invariants + M01F ground
  truth. Runs against the ISO outside the repo (override:
  `DR_SCENARIO_DIR`).
- `scripts/test-scenario.js` (6th suite) — end-condition semantics
  (`src/js/scenario.js`).

## Grammar quick reference (verified against the whole corpus)

```
.scn   SetVersion(n) / SetDefaultTerrain(name) / SetTechLevel(n)
       SetTeam(n){ SetTeamSide(0=FG,1=IMP,2=Togra — 3 exists: M13T)
                   SetGroup(n) SetCredit(c) SetCPULoad(c)
                   SetStartLocation(x y)          ; pixels
                   SetEnd(file.end)               ; default if absent
                   SetFSM(easy.fsm medium.fsm hard.fsm)
                   SetAlliance(t0..t7) }          ; 0 enemy 1 neutral 2 ally
       SetDefaultTeam(n)                          ; re-set per section
       AddThingAt(id proto x y)                   ; scenery (trees/rubble)
       AddBuildingAt(id proto x y dummy_msc)
       AddDamagedBuildingAt(id proto x y dummy_msc pct)
       PutUnitAt(id proto x y)
       AddWaypoint(unitId Move x y 0)             ; trails
       DefineRegion(id r x1 y1 x2 y2)             ; RECT, PIXELS (tile = 24px)
       DefineSpecialForces(id team){ unit ids }   ; pulled out of AI control
       SetSOrderTrail(id Local Loop Forward) / SetSOrderAutoMove(id 0|1)
       SetTactAI(id pursuit tolerance independence)
.end   DefineEndCondTree(timeLimit){ DefineCondState(){
         actions (TriggerMessage / SetAlliance / BonusCredits / Give|TriggerSpecialForces)
         DefineCondition(a b c d "msg"){ criteria tree — CritAND/OR/NOT,
         CritTimer(Game), CritDestroyUnit/Building (bare-id lists),
         CritHaveCredits, CritBuildBuilding/Unit, CritInRegion, ... } } }
.fsm   DefineAICondTree(){ DefineCondState(){ DefineCondition(...)
         SetAIPFile / TriggerSpecialForces(group region) /
         AdjustRegionPri(region ...) / SetAlliance / BonusCredits } }
```

## Corpus facts locked into test-scn.js

- 82 missions: FIXED (campaign, FG+IMP+tutorial+M13T+T1-T4), MULTI
  (skirmish maps), SINGLE/DEFAULT + CAMPAIGN/DEFAULT (TACTICS.*).
- Filenames are UPPERCASE on disc; scripts reference lowercase. Always
  resolve case-insensitively.
- `SetTeamSide(3)` exists (M13T team0, T4, 4INFNTRY) — Auran's own
  comments only document 0-2. Treat 3 as the Togran-active flavour.
- M09F.SCN ships broken FSM names: `M092.fsm`-`M095.fsm` (missing F;
  files are M09F2-F5.FSM). The 1997 engine fell back to the default
  FSM — the port's loader must replicate the graceful fallback.
- `GiveSpecialForces(group team)` — second arg is a TEAM (0-8), NOT a
  region. Only `TriggerSpecialForces(group region)` targets a region;
  region 0 there = "no destination".
- 281 special-forces unit ids across the corpus are NOT in their .SCN —
  they must be .MAP-defined objects (verifiable once the map converter
  lands).
- 55 missions have no `.END` on any team = default kill-all; 27 carry
  end trees. Mission dirs can hold several .END/.FSM — pair via the
  SCN's own SetEnd/SetFSM, never by filename guess.
- GAMEMSG.TXT sits in many mission dirs (scriptable game-message
  system; the Space-jump foundation from the 12-07 ISO archaeology).

## Port state after this groundwork

- `src/js/scenario.js` — `Scenario.setup(matrix, humanTeam)` +
  `checkGameOver(objects)` implementing the default kill-all with the
  manual's no-lose-state semantics (you lose when another team wins;
  allies keep your side alive — donations rule). `game.js` delegates
  `_checkGameOver` to it; without a matrix the byte-for-byte 2013
  two-player rule runs (fg1/imp1/test1 unchanged). `game.start()`
  resets scenario state.
- Verified: 6/6 suites green, boot-smoke 9/9.

## Roadmap (each its own slice, light & fast)

1. ~~**.MAP binary converter**~~ **DECODED (2026-12-08, `MAP-FORMAT.md`)** —
   binary format fully reversed from `DKREIGN.EXE`; `scripts/map-parse.js` +
   `scripts/test-map.js` (suite #7, 111/111 maps incl. extras) parse all
   headers, 6-byte tile records, and 16 RLE tail layers. Resources (`impmn`/
   `impww`) live in `.SCN` buildings, not `.MAP`. Construction Kit Guide
   digested in `INFO-KIT-CK.md` (16×8 tilesets, 10-level elevation, alliance
   merge rule landed in `Scenario.relMerged`). `extras/Evolution_of_Xenite_II_vX2.01.zip`
   also provides 35 modern `.AIP` files + `DEF_*.FSM`s for reference.
2. **.SCN + .MAP → vertical slice (`js/levels/m01f/`)** — tile-art mapping
   (using ISO `PAKUTILS`/`SPRUTILS`), proto table, teams→player slots,
   credits, alliances into `Scenario.setup`, things/buildings/units
   placement, regions + special forces as data — all the way to a playable
   `m01f` in the browser.
3. **.END interpreter** — criteria subset first (CritDestroyUnit/
   CritHaveCredits/CritBuildBuilding cover M01F), state machine later.
4. **.FSM interpreter** — SetAIPFile switching on CritTimerGame, SF
   triggers, AdjustRegionPri.
5. **BUCS semantics** behind the existing AIP parse (economy/strategy),
   per the aipmanual formulas — building on the live StrategyAI v2 fighting
   brain (D24).
