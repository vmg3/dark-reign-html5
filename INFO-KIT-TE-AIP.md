# INFO KIT — Tactics Engine & AIP originals (Parker's drops, 2026-12-07)

Sources (kept verbatim next to the repo, do not move):
- `../te.pdf` — "The Official Tactics Engine Configuration Guide", Auran, 57pp (1997)
- `../aipmanual.pdf` — "AIP and Scenario End Conditions Guide", Auran, 23pp

Re-extract anytime: `pdftotext -layout ../te.pdf /tmp/te.txt && pdftotext -layout ../aipmanual.pdf /tmp/aip.txt`
(Auran conditions-of-use, p.2 of both: non-commercial use; if text is ever
reproduced, their conditions block must accompany it. Digest only here.)

---

## te.pdf — the data-driven config bible (what the original engine ate)

Section 1 ENGINE CAPABILITIES — the unit/weapon model:
- Unit characteristics: movement type (ground / hover / fly / tunnel / fixed),
  select+response sounds, side number, cost (credits AND time), hitpoints,
  hitsize, seeing range, armour class, human/non-human flag, weapon,
  prerequisite system.
- Weapons: linear/homing movement, range / maxammo / firedelay, target-class
  flags (flyer/ground/ground-unit/indirect/building/nonhuman/human),
  persistent damage, fire+hit explosions, offensive rating, speed.
- Special abilities: morph (into units AND overlays), build ability,
  sabotage, phasing, healing/repairing, RunDown, veteran ability,
  self-destruct, units attached to buildings, unit transports,
  alternate state, decoys, camouflage, spying, boosters, charge weapons,
  boomerang, CanGrab.
Section 2 ART — tilesets, palette, blending, animated tiles, unit sprites
(simple/complex), shadows, building sprites, animation sprites, isoview
sprites, hotspots (animation/explosion/unit).
Section 3 SOUNDS.
Section 4 TEXT-FILE CONFIGURATION — the actual data files and every Set*()
call the engine parsed:
- `animate.txt` (animations, explosions)
- `build.txt` (SetBuildingImages, SetDescription, SetRequirements, SetMaker,
  SetEquivalence, SetSide, SetRepairCost, SetSeeingRange, SetCost, SetSell,
  SetVulnerability, NeedResource() + efficiency-from-resources model,
  CanMake(), upgrading buildings, minimap-giving buildings, decoy buildings,
  crew-less buildings, craters, spiable buildings, healing/repairing
  buildings, SetResourceSale, animations (repair/board/rearm/idle),
  transporting buildings)
- `damage.txt`, `overlay.txt`, `ovleff.txt`, `trneff.txt`
- `units.txt` (DefineUnitType + ~40 Set*: SetMoveMode, SetPhysics,
  SetStrength, SetHitsize, SetShadowImage, IsHuman, CanOnlyShootHumans/
  NonHumans, SetIdleAnimation, SetType, SetPrereqs, SetTechLevel,
  SetRundownInfo, AddPart, SetRotationRate, RotationalArc, SetImage,
  SetMoveAnimation, AddWeapon(weapon section unit_cycles),
  SetStandingAnimation, SetHealthExplosion, SetResourceTransport,
  SetTransportLoad/UnLoadAnimation, morph/spy/camouflage/carry/
  underground-transporter/alternate-state/charge-weapon variants)
- `weapon.txt` (SetMovement, SetAnimation, SetAttributes, SetSpeed,
  SetOffense, SetFireExplosion, SetFireSound, SetHitExplosion, CanShoot*
  family, PersistentDamage, weapon TYPES: Shredder / Vortex / Wave)

WHY IT MATTERS: this is the Rosetta stone for data-driven fidelity. The port
hardcodes JS protos; `iso-extract/INSTALL/DATA/` holds the original .txt
files (GENERAL.TXT already mined for HEAL_SPEED etc.). Any "load the
original data instead of transcribing" work has its exact grammar here.

---

## aipmanual.pdf — the AI brain (tactical + strategic + scenario scripting)

TACTICAL AI (both human and AI units — the port's per-unit
pursuit/tolerance/independence panel already exists in interface.js):
- Targeting system + unit behaviour system.
- Projectile response: units within a response radius are INFORMED (radius =
  max(projectile area-of-effect, designer radius per target class — one
  radius for units, one for buildings)); a unit responds only if it meets at
  least one "will respond" criterion and NO "won't respond" criterion.
- Response: can attack shooter -> run toward shooter by the response radius;
  cannot -> run away by sight range; unreachable -> random point within
  seeing range. Afterwards: return to previous orders; if idle and pursuit <
  high, return to initial location.
- The flowchart gates (unmoving / independence / attacking / existing orders /
  target dangerous / non-aggressive response) map to the Tactic panel settings.

STRATEGIC AI = TAS + BUCS, all knobs live in the .AIP file header:
- `recompute_strategy_period` (cycles between planning phases).
- Matching priorities: threat, distance (negative!), defend_buildings,
  attack_enemy_base, persistence, exploration, scripted.
- Formula 1 (explored goal): threat_p×threat + distance_p×distance +
  defend_p×our_buildings + attack_p×enemy_buildings + scripted_p×scripted +
  persistence_p (same goal as last time).
- Formula 2 (unexplored): distance_p×distance + scripted_p×scripted +
  exploration_p + persistence_p.
- Force commitment: min/max_matching_force_ratio (skip goal if can't meet
  min; never exceed max), max/min_building_defense_force_ratio (extra troops
  per building in goal region — "not exactly what they say", adds avg-strength
  units per building).
- Threat RELAXATION: threat bleeds to neighbour regions;
  relaxation_cycles = how far, relaxation_coefficient = how much per hop,
  rescaled afterwards. (Cooked example: 100 threat, coef 0.5, 2 cycles ->
  self 100, 1-away 50, 2-away 12.5.)
- Squads: formed per grid cell, matching allocates, squads re-formed per
  goal, minimum force requirement or nothing is sent.

BUCS (the port ALREADY PARSES this — economy.js/strategy.js + the
test-upgrades suite: FDMED1.AIP, Slush_fund/Base_building/Offensive,
NUMBER_TO_HAVE, RATIO_TO_HAVE scaling... this manual is the semantics spec
behind those parses):
- Accounts: each = linear build program + budget share of team money.
  UNLIMITED budget = first dibs, use sparingly, never put RATIO items in it.
- Account element = priority (int) + item name (as in units.txt) + build
  method + amount.
- Build methods: NUMBER_TO_HAVE (top-up to N on map), NUMBER_TO_BUILD
  (build N more), RATIO_TO_BUILD (forever, lowest priority only),
  RATIO_TO_HAVE (fix ratios immediately then RATIO_TO_BUILD).
  All elements at one priority level must share the method.
- Priority semantics: account builds only its highest unmet level; across
  accounts contending for one facility, level n vs m wins n/(n+m) of
  conflicts.
- Replacement regression: a destroyed NUMBER_TO_HAVE item pulls the account
  back to that level (base maintenance trick).
- Prereqs unsatisfied = element stalls that level (other same-level items
  still build); designers must keep AIPs buildable.
- Exact BUCS grammar shown (UNIT_CONSTRUCTION_PROGRAM / ACCOUNT_ELEMENT /
  #DATA ... #END_DATA; commas+semicolons matter; #END_DATA misspelling kills
  the load).

FSM + SCENARIO SCRIPTING — NOT in the port at all (grep: zero hits for
DefineEndCondTree/CritTimer/SpecialForces). This is the campaign-port spec:
- .scn file structure: scenario stuff (terrain, version) / team stuff
  (credits, end condition, FSM) / scenario stuff (start buildings+units+
  credits, team) / regions / special forces groups.
- SetTeam(n) { SetTeamSide(0=FreedomGuard,1=Imperium,2=civilian);
  SetCredit(x); SetEnd(file.end); SetFSM(easy.FSM medium.FSM hard.FSM) }.
  Default FSM name: def_tt_v.FSM (team type, difficulty 1..3); search order:
  scenario dir, then \AIP dir. Default end condition = kill-all non-allies.
- SetAlliance(t0..t7): 0 enemy / 1 neutral / 2 ally, per-team asymmetric
  view; default = everyone enemy.
- DefineRegion: RECT or CIRC in PIXELS (tile = 24px; 0,0 top-left).
  CIRCULAR REGIONS CANNOT BE USED FOR AI/SPECIAL FORCES.
- DefineSpecialForces(id team){unit ids...} — pulls units OUT of AI control;
  FSM drives them via TriggerSpecialForces/ReleaseSpecialForces/
  GiveSpecialForces.
- DefineEndCondTree(time_limit){DefineCondState...}: state 0 = WIN (no lose
  state — you lose only when another team wins; donations can revive you).
  time_limit 0 = no limit; bonus-time criteria can extend it.
- DefineAICondTree(){DefineCondState...}: the AI's FSM — switches AIPs
  (SetaiPFile), adjusts region priorities (AdjustRegionPri), awards credits
  (BonusCredits), messages (SetMessageFile/TriggerMessage).
- DefineCondState: actions run on entry; criteria = transition triggers.
- Criteria catalogue (~30): CritOR/AND/NOT composites, More/LessUnitsThanEnemy,
  CritTimer/CritTimerGame, CritStealPlan, CritHoldRegion/CritHarassRegion,
  CritBuildBuilding/CritBeginBuildBuilding/CritBuildUnit,
  CritMoveUnitsToRegion, CritDestroyBuilding/CritDestroyThing/CritDestroyUnit,
  CritCollectMineral/CritCollectWater, CritKillEnemyUnits/CritKillTeamUnits,
  CritDestroyEnemyBuildings/CritDestroyTeamBuildings, CritKillAll/
  CritKillAllAndAllies, CritDestroyBuildingType/CritKillUnitType,
  CritEnemyInRegion/CritInRegion/CritTeamInRegion, CritHaveCredits.

---

## Port coverage today (verified by grep 2026-12-07)

| Layer | State |
|---|---|
| AIP/BUCS parse | DONE at parser level (economy.js, strategy.js; test-upgrades suite). Semantics above are what behaviour-building needs next. |
| Per-unit tactical panel (pursuit/tolerance/independence) | EXISTS (interface.js TACTIC presets, player.js default_tactic). Original flowchart semantics above if we want exact fidelity. |
| FSM / end conditions / regions / special forces | ABSENT (zero grep hits). Required for the ISO campaign port; .scn SetTeam syntax + criteria catalogue above are the spec. |

Sequencing note for the campaign-port slice (Parker's direction call pending):
.scn team blocks + default kill-all end condition first; FSM interpreter +
criteria subset second; special forces + regions third. The .SCEN/.MAP
converter pairs (164 campaign missions in iso-extract) all lean on this layer.
