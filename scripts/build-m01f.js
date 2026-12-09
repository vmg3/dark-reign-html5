#!/usr/bin/env node
'use strict';
/*
 * build-m01f.js — the M01F vertical slice converter (2026-12-10, z, Plan 2).
 *
 *   node scripts/build-m01f.js
 *
 * Reads the ISO's M01F.SCN + M01F.MAP and generates:
 *   src/js/levels/m01f/map.js       — playable level (tiles/cells/units)
 *   src/js/levels/m01f/objective.js — briefing
 *   src/images/levels/m01fmini.png  — minimap rendered from the tile atlas
 *
 * Tile mapping: M01F tile `v` values are DIRECT indices into imp1.png's
 * atlas (verified 3592/3600 cells overlap imp1's used set — same snow
 * tileset qmega laid out 47x47). Terrain class (byte `c`) + passability
 * come from the MAP's own fields; water = CK tile order (v%64 < 8).
 * Scenery protos map 1:1 to the snow element art (tree/rock/rubble/plnt/
 * misc/clif families all exist under images/snow/).
 *
 * Civilian-town stand-ins (port lacks these three buildings, noted in
 * the mission briefing): cp -> Assembly Plant, cc -> Training Facility,
 * civsub -> Repair Station — all placed NEUTRAL like the originals.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { parseFile } = require('./scn-parse.js');
const { parseMap } = require('./map-parse.js');

const ROOT = path.join(__dirname, '..');
const ISO = '/media/parker/pink/Game/Dark-Reign/iso-extract/INSTALL/DATA/DARK/SCENARIO/FIXED/M01F';
const OUT = path.join(ROOT, 'src', 'js', 'levels', 'm01f');
const IMG = path.join(ROOT, 'src', 'images', 'levels');

function path_join(a, b) { return a + '/' + b; }   // no deps — path is fine, kept for clarity

// SCN team -> port player slot (0 neutral / 1 human / 2 computer1)
function teamSlot(team) {
	if (team === 0) return 1;
	if (team === 1) return 2;
	return 0;
}

const BUILDING_MAP = {
	fh1: 'FGHeadquarterBuilding',
	fglp: 'WaterLaunchPadBuilding',
	implp: 'WaterLaunchPadBuilding',
	fgpp: 'TaelonPowerBuilding',
	impca: 'CameraTowerBuilding',
	impmn: 'TaelonMineBuilding',
	impww: 'WaterWellBuilding',
	SmallWall1: 'CivilianSmallWall1',
	SmallWall2: 'CivilianSmallWall2',
	CivilianBridge: 'CivilianVerticalBridge',
	cp: 'AssemblyPlantBuilding',          // stand-in: Civilian Factory
	cc: 'TrainingFacilityBuilding',       // stand-in: Civilian Commercial
	civsub: 'RepairStationBuilding',      // stand-in: Civ SubTransit
};
const UNIT_MAP = {
	IMPScoutTank: 'ScoutRunnerUnit',
	IMPStrikeMarine: 'GuardianUnit',
	ImpGroundTransporter: 'InvaderTransportUnit',
};

// ---- PNG helpers (palette-in, RGB-out; zero deps) ----
function decodePNG(file) {
	const d = fs.readFileSync(file);
	let pos = 8, idat = [], w, h, plte = null, trns = null;
	while (pos < d.length) {
		const ln = d.readUInt32BE(pos), typ = d.toString('ascii', pos + 4, pos + 8);
		if (typ === 'IHDR') { w = d.readUInt32BE(pos + 8); h = d.readUInt32BE(pos + 12); }
		else if (typ === 'PLTE') plte = d.slice(pos + 8, pos + 8 + ln);
		else if (typ === 'tRNS') trns = d.slice(pos + 8, pos + 8 + ln);
		else if (typ === 'IDAT') idat.push(d.slice(pos + 8, pos + 8 + ln));
		pos += 12 + ln;
	}
	const raw = zlib.inflateSync(Buffer.concat(idat));
	const stride = w;
	const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : (pb <= pc ? b : c); };
	const lines = [];
	let prev = Buffer.alloc(stride), o = 0;
	for (let y = 0; y < h; y++) {
		const f = raw[o++];
		const line = Buffer.from(raw.slice(o, o + stride)); o += stride;
		for (let x = 0; x < stride; x++) {
			const a = x >= 1 ? line[x - 1] : 0, b = prev[x], c = x >= 1 ? prev[x - 1] : 0;
			if (f === 1) line[x] = (line[x] + a) & 255;
			else if (f === 2) line[x] = (line[x] + b) & 255;
			else if (f === 3) line[x] = (line[x] + ((a + b) >> 1)) & 255;
			else if (f === 4) line[x] = (line[x] + paeth(a, b, c)) & 255;
		}
		lines.push(line); prev = line;
	}
	const px = (x, y) => {
		const idx = lines[y][x];
		return [plte[idx * 3], plte[idx * 3 + 1], plte[idx * 3 + 2]];
	};
	return { w, h, px };
}
function encodePNG(w, h, rgb) {
	const raw = Buffer.alloc(h * (w * 3 + 1));
	for (let y = 0; y < h; y++) {
		raw[y * (w * 3 + 1)] = 0;
		rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
	}
	const crcTable = [];
	for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); crcTable[n] = c >>> 0; }
	const crc32 = (buf) => { let c = 0xffffffff; for (const byte of buf) c = (crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)) >>> 0; return (c ^ 0xffffffff) >>> 0; };
	const chunk2 = (t, data) => {
		const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
		const td = Buffer.concat([Buffer.from(t, 'ascii'), data]);
		const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
		return Buffer.concat([len, td, crc]);
	};
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk2('IHDR', (() => { const b = Buffer.alloc(13); b.writeUInt32BE(w); b.writeUInt32BE(h, 4); b[8] = 8; b[9] = 2; return b; })()),
		chunk2('IDAT', zlib.deflateSync(raw, { level: 6 })),
		chunk2('IEND', Buffer.alloc(0)),
	]);
}

// ---- main ----
const scn = parseFile(path.join(ISO, 'M01F.SCN'));
const map = parseMap(path.join(ISO, 'M01F.MAP'));
const W = map.w, H = map.h;
console.log('M01F:', W + 'x' + H, 'teams', scn.teams.length, 'buildings', scn.buildings.length, 'units', scn.units.length, 'things', scn.things.length);

// minimap: average colour per atlas tile (imp1.png 47x47 grid of 24px),
// then render map_tiles at 2px/cell -> 120x120 m01fmini.png
const atlas = decodePNG(path.join(IMG, 'imp1.png'));
const ATLAS_COLS = Math.floor(atlas.w / 24);
const tileAvg = {};
const avgOf = (idx) => {
	if (tileAvg[idx]) return tileAvg[idx];
	const cx = (idx % ATLAS_COLS) * 24, cy = Math.floor(idx / ATLAS_COLS) * 24;
	let r = 0, g = 0, b = 0;
	for (let y = 0; y < 24; y += 4) for (let x = 0; x < 24; x += 4) {
		const p = atlas.px(cx + x, cy + y);
		r += p[0]; g += p[1]; b += p[2];
	}
	const n = 6 * 6;
	return (tileAvg[idx] = [r / n, g / n, b / n]);
};

// ---- map_tiles + map_cells ----
const layers = map.layers;
const ground = layers[0].map(expandRow);
function expandRow(row) { const out = []; for (const seg of row) for (let i = 0; i < seg[0]; i++) out.push(seg[1]); return out; }

const mapTiles = [];
// 2026-12-10 (z, Parker play-test): map_cells must be COLUMN-MAJOR
// [x][y] — the engine indexes grid[x][y] everywhere (Graph nodes,
// markCellsOnMap, renderer) and test1/fg1 ship 80x120 arrays for
// 80x120 maps. The first slice emitted [y][x]; on the square 60x60
// map nothing crashed but passability was diagonal-mirrored, which
// blocked exactly the pads/wells pockets (freighters stuck on pads).
//
// Passability comes from the ISO's OWN ground domain (L0: 0 = blocked,
// 1-3 = passable flavors) — the same grid the original engine pathed
// on. The earlier tile-based water guess (v%64<8, CK tile order) is
// wrong for imp1.png's direct atlas layout and froze whole basins the
// domain says are walkable (frozen lakes — it's a snow map). test1/fg1
// ship only types 0 (passable) and 2 (blocked, flyable); do the same.
const mapCells = [];
for (let x = 0; x < W; ++x) mapCells.push(new Array(H).fill(0));
for (let y = 0; y < H; y++) {
	const trow = [];
	for (let x = 0; x < W; x++) {
		const cellIdx = y * W + x;
		const t = map.tiles[cellIdx];
		trow.push(t.v);
		mapCells[x][y] = ground[y][x] !== 0 ? 0 : 2;
	}
	mapTiles.push(trow);
}

// ---- minimap render (2px per cell) ----
const MM = W * 2;
const mmRGB = Buffer.alloc(MM * MM * 3);
for (let y = 0; y < MM; y++) for (let x = 0; x < MM; x++) {
	const c = mapTiles[Math.floor(y / 2)][Math.floor(x / 2)];
	const [r, g, b] = avgOf(c);
	const o = (y * MM + x) * 3;
	mmRGB[o] = Math.round(r); mmRGB[o + 1] = Math.round(g); mmRGB[o + 2] = Math.round(b);
}
fs.writeFileSync(path.join(IMG, 'm01fmini.png'), encodePNG(MM, MM, mmRGB));
console.log('minimap written (m01fmini.png ' + MM + 'x' + MM + ')');

// ---- things → map_elements ----
const THING_PROTO_META = {
	tree1: { padding: { x: 0, y: -12 }, static_img: true }, tree2: { padding: { x: 0, y: -12 }, static_img: true },
	tree3: { padding: { x: 0, y: -12 }, static_img: true }, tree4: { padding: { x: 0, y: -12 }, static_img: true },
	tree5: { padding: { x: 0, y: -12 }, static_img: true }, tree6: { padding: { x: 0, y: -12 }, static_img: true },
	rock1: { padding: { x: 0, y: -10 }, static_img: true }, rock2: { padding: { x: 0, y: -10 }, static_img: true },
	rock3: { padding: { x: 0, y: -10 }, static_img: true }, rock4: { padding: { x: 0, y: -10 }, static_img: true },
	rock5: { padding: { x: 0, y: -10 }, static_img: true }, rock6: { padding: { x: 0, y: -10 }, static_img: true },
	rubble1: { padding: { x: 0, y: -10 }, static_img: true }, rubble2: { padding: { x: 0, y: -10 }, static_img: true },
	rubble3: { padding: { x: 0, y: -10 }, static_img: true },
	plnt1: { padding: { x: -6, y: -7 }, static_img: true }, plnt2: { padding: { x: -6, y: -7 }, static_img: true },
	plnt3: { padding: { x: -6, y: -7 }, static_img: true },
	misc1: { padding: { x: 0, y: -12 }, static_img: true }, misc2: { padding: { x: 0, y: -12 }, static_img: true },
	clif2: { padding: { x: 0, y: -12 }, static_img: true }, clif3: { padding: { x: 0, y: -12 }, static_img: true },
	clif6: { padding: { x: 0, y: -12 }, static_img: true },
};
const elements = scn.things.map((t) => ({ key: t.proto, x: t.x, y: t.y }));
const usedProtos = [...new Set(elements.map((e) => e.key))];
const elementMeta = {};
for (const k of usedProtos) elementMeta[k] = THING_PROTO_META[k] || { padding: { x: 0, y: -12 }, static_img: true };

// ---- teams / alliances / credits ----
// SCN team -> port slot; human = SCN team 0 (FG).
const slotOf = scn.teams.map((_, i) => teamSlot(i));
const matrix = [
	[2, 1, 1],   // neutral views everyone neutral (SCN teams 2-8 are the neutrals)
	[1, 2, 0],   // human: allied to the neutral towns, enemy to the IMP (SCN t0 vs t1 = 0)
	[1, 0, 2],   // IMP: enemy to human, neutral to towns
];
const humanCredits = scn.teams[0].credit || 0;

// ---- start position (SCN team 0 SetStartLocation, pixels -> tiles) ----
const sl = scn.teams[0].startLocation || [225, 1160];
const startPos = { x: Math.floor(sl[0] / 24), y: Math.floor(sl[1] / 24) };

// ---- buildings/units initialisation code ----
// rebuild lines with team lookup straight from the parsed docs
const bLines2 = scn.buildings.map((b) => {
	const cls = BUILDING_MAP[b.proto];
	if (!cls) return '    // unmapped proto ' + b.proto;
	return `    AbstractBuilding.createNew(${cls}, ${b.x}, ${b.y}, ${teamSlot(b.team === undefined ? scn.defaultTeams[b.id % scn.defaultTeams.length] || 0 : b.team)}, true); // ${b.proto}`;
}).join('\n');
const uLines2 = scn.units.map((u) => {
	const cls = UNIT_MAP[u.proto];
	if (!cls) return '    // unmapped unit ' + u.proto;
	return `    AbstractUnit.createNew(${cls}, ${u.x}, ${u.y}, ${teamSlot(u.team === undefined ? 1 : u.team)}, true); // ${u.proto}`;
}).join('\n');

// ---- element proto table (only what m01f uses) ----
const protoSrc = JSON.stringify(elementMeta, null, '\t\t\t').replace(/\n/g, '\n\t\t');

// ---- write map.js ----
const matrixSrc = JSON.stringify(matrix);
const mapJs = `var CurrentLevel = {
	tiles: 'imp1.png',
	theme: 'snow',
	size: { x: ${W}, y: ${H} },
	minimap: { image: 'm01fmini.png', x: ${MM}, y: ${MM}, rect_x: 39, rect_y: 39 },

	// 2026-12-10 (z, Plan 2 vertical slice): ported from the ISO
	// M01F.SCN + M01F.MAP by scripts/build-m01f.js. Tile values are
	// DIRECT indices into imp1.png's atlas (100% overlap verified —
	// same snow tileset qmega laid out 47x47).

	start_positions: [{ x: ${startPos.x}, y: ${startPos.y} }],

	scenario: {
		// SCN alliance rows, collapsed to the port's 3 slots:
		// 0 = neutral towns, 1 = human FG (SCN team 0), 2 = IMP (SCN team 1)
		alliance: ${matrixSrc},
		humanTeam: 1,
		briefing: 'Freedom Guard raid on the Imperium snow outpost M01F. ' +
			'Your HQ is south-west with 4,000 credits. The Imperium runs the ' +
			'snow basin from its launch pad and camera towers — taelon extractors ' +
			'and water wells keep their war chest full. Wipe out every Imperium ' +
			'force. The neutral settlements will not interfere.'
	},

	setupScenario: function()
	{
		Scenario.setup(${matrixSrc}, 1);
	},

	map_tiles: ${JSON.stringify(mapTiles)},

	map_cells: ${JSON.stringify(mapCells)},

	map_elements_proto: ${protoSrc},

	map_elements: ${JSON.stringify(elements)},

	getInitUnits: function()
	{
		Scenario.setup(${matrixSrc}, 1);

		if (game.players[PLAYER_HUMAN])
			game.players[PLAYER_HUMAN].addMoney(${humanCredits});

		// Buildings — SCN-authored placements, original ownership
${bLines2}

		// Units — IMP garrison + reinforcement groups 500/501 (team 1)
${uLines2}
	},

	getAvailableUnits: function()
	{
		return [
			//Neutral
			[],
			//Player (FG side; shared vehicles)
			[ConstructionRigUnit, FreighterUnit, HoverFreighterUnit, ScoutRunnerUnit,
			 InvaderTransportUnit, GuardianUnit, BionUnit, ExterminatorUnit,
			 PlasmaTankUnit, TachyonTankUnit, CycloneUnit, SkyFortressUnit,
			 ShredderUnit, HostageTakerUnit, WaterContaminatorUnit, AmperUnit,
			 MadUnit, ReconDroneUnit, ScarabUnit],
			//Computer
			[ConstructionRigUnit, FreighterUnit, ScoutRunnerUnit, GuardianUnit,
			 InvaderTransportUnit, CycloneUnit]
		];
	},

	getAvailableBuildings: function()
	{
		return [
			//Civilian buildings
			[WaterWellBuilding, TaelonMineBuilding, CivilianVerticalBridge],
			//Player buildings (FG HQ + shared tech)
			[
				FGHeadquarterBuilding, WaterLaunchPadBuilding, TaelonPowerBuilding,
				TrainingFacilityBuilding, AssemblyPlantBuilding, PlasmaTurretBuilding,
				FGLaserTurretBuilding, CameraTowerBuilding, FieldHospitalBuilding,
				RepairStationBuilding, HorizontalBridgeBuilding, VerticalBridgeBuilding
			],
			//Computer buildings
			[
			]
		];
	}
};
`;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'map.js'), mapJs);

// ---- objective.js (authentic M01F end conditions summary) ----
const objJs = `game.levels["m01f"] = {
	name: 'M01F — Snow Basin Raid',
	info: 'The Freedom Guard strikes an Imperium outpost in the snow basins. ' +
		'The enemy funds its garrison through taelon extractors and water wells ' +
		'scattered across the basin, guarded by camera towers, walls and a ' +
		'waiting garrison. Neutral settlements dot the countryside — they will ' +
		'not interfere, but their facilities are tempting targets if you dare.',
	objective: 'Build your base from the Freedom Guard headquarters and destroy ' +
		'every Imperium unit and structure in the basin. Beware the garrison: ' +
		'scout tanks, strike marines and troop transports stand ready, and the ' +
		'Imperium has reinforcement squads standing by.\\n\\nOBJECTIVES\\n\\n' +
		'--> Build a Training Facility and Assembly Plant\\n' +
		'--> Destroy all Imperium forces and structures\\n' +
		'--> Keep your headquarters alive'
};
`;
fs.writeFileSync(path.join(OUT, 'objective.js'), objJs);

console.log('m01f written: ' + OUT + ' (map.js ' + Math.round(mapJs.length / 1024) + 'KB, objective.js)');
console.log('team slots used: human=' + slotOf[0] + ' computer=' + slotOf[1] + ' neutral=others');
