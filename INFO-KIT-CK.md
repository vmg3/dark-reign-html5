# INFO KIT — Construction Kit Guide (Parker's drop, 2026-12-08)

Source: `../extras/extracted/ckmanual/ckmanual.pdf` — "The Official
Tactics Engine Construction Kit Guide", Auran, 18pp. Completes the
Auran doc set next to te.pdf (data files) + aipmanual.pdf (AI/END).
Digest only here (Auran conditions-of-use: non-commercial; their
conditions block must accompany any verbatim reproduction).

## Tilesets — the art Rosetta (Terrain Menu + Glossary)

- **16 tiles per tileset, 8 variations each**; tiles 24×24 px.
- Tile meanings (the CK's fixed layout; the TE guide lets text files
  redefine effects, but the ORDER is load-bearing for Autoridge):
  1 water/ocean · 2-4 normal ground · 5-6 muddy · 7-8 rough ·
  9 road · 10 road/building base · 11-12 hill slopes · 13-16 cliffs
  (11-12 for grade 6-8, 13-16 for grade 9 = steep cliffs).
- Variation 'R' = paint a random one of the 8; 1-8 pins it.
- **4 blending masks per tileset** blend adjacent tiles (alpha).
- Buildings get a footprint of Tile 10 (cleared base) placed under
  them; units keep a 1-tile land ring (water can't be painted under).
- Terrain = tileset + overlays sharing one palette.

## Elevation — the port's missing model

- **10 elevation levels** (1-10, water fills up to the sea-level
  setting); elevation affects **Line of Sight and Movement**.
- Altitude painting is separate from terrain painting; 'A' overlays
  the elevation numbers in the editor.
- Elevation 0 is NOT listed — levels run 1..10.
- NOTE for the converter: one .MAP tail layer may be the altitude
  grid (CK paints altitude as a per-tile value) — TACTICS.MAP's
  layer values (2..25) fit 1..10 + noise better than the binary
  masks do; confirm empirically before wiring.

## Overlay = scenery = the .SCN AddThingAt layer

Overlays (trees, rocks) are unowned map objects — the CK paints them
with spray brushes; the SCN stores them as AddThingAt. Multiple
overlays can be selected and spray-painted together.

## Resources on the Neutral team

Resources are placed as BUILDINGS under team 'N' (neutral) — matches
impmn (Taelon Mine) / impww (Water Extractor) in the .SCN. Civilians
are also team N. Team colours 1-8: orange/red/cyan/green/blue/brown/
white/purple.

## Paths (the SCN SetSOrderTrail semantics)

Path modes: **Ping Pong** (back-and-forth), **Loop** (shortest route
back to waypoint 1), **Once to End** (single pass then stop). One path
per unit. The SCN writes e.g. `SetSOrderTrail(id Local Loop Forward)`
— mode word (Loop/PingPong/Once) + direction (Forward), "Local" still
unconfirmed (probably "local waypoints vs shared"?).

## Orders & behaviours (matches port TACTIC_ORDER_* constants)

Orders: Scout / Harass (pot-shot and run) / Search and Destroy.
Behaviours: Guard, Pursue, Default; manual = **Pursuit Range +
Damage Tolerance + Independence** — exactly SetTactAI(pursuit
tolerance independence) in the .SCN and exgeneral.txt's
"Tenacity / DamageTolerance / Autonomy (0-2)".

## End conditions & FSMs

- Default end condition = "Destroy All Opponents"; teams without a
  .END use it (the 55/82 no-END missions).
- One .END per team, one FSM per team (FSM picked per difficulty —
  the SetFSM(easy medium hard) triple).
- The CK ships a library of FSMs — the DEF_*.FSM family seen in the
  terr99rc2 pack (and AIP/ on the ISO).
- Regions: drawn in the CK, given an ID, referenced by END/FSM files
  (Draw Region). Unit IDs toggle — the CritDestroyUnit id lists.

## Alliances — THE MERGE RULE (fidelity fix landed from this)

"Only one side has to be an enemy for both to become enemies, but
both sides have to be set to allies for them to ally."
→ gameplay relationship = merge(a→b, b→a): enemy if either hostile,
ally only if both ally, else neutral. Landed as Scenario.relMerged()
and used by the kill-all checks (suite: one-sided enemy -> ENEMY,
ally+neutral -> NEUTRAL).

## Editor odds and ends worth keeping

- Map size limits: 20×20 .. 500×500 tiles, rectangular allowed.
- Teams without a Start Position get top-left corner.
- Multiplayer scenarios have NO end-condition menu (MP end conditions
  unsupported by the engine).
- CK hotkeys: T next tileset, A altitude overlay, SHIFT-A overlay/
  building terrain effects, SHIFT-Z screenshot, CTRL-Q launch,
  SHIFT-Q back to menu (the in-game editor is entered via SHIFT+Q
  from a CK-launched mission — manual p.57).
- Randomise map: Seed / Grain / Water Level (1-10) — a map GENERATOR
  exists in the engine; a fun candidate for the port later.
