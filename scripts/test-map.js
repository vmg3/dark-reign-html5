#!/usr/bin/env node
'use strict';
/*
 * Dark Reign — .MAP decoder suite (2026-12-08, z).
 *
 * Checks scripts/map-parse.js against the ISO campaign extract and the
 * extras map packs. The corpus lives OUTSIDE the repo; both roots are
 * optional (skipped with a note if missing) so the suite works on any
 * checkout.
 *
 *   node scripts/test-map.js
 */
const fs = require('fs');
const path = require('path');
const { parseMap } = require('./map-parse.js');

const REPO = path.join(__dirname, '..');
const ROOTS = [
	path.join(REPO, '..', 'iso-extract', 'INSTALL', 'DATA', 'DARK', 'SCENARIO'),
	path.join(REPO, '..', 'extras', 'extracted'),
];

let pass = 0, fail = 0;
function ok(cond, name) {
	if (cond) { pass++; console.log('PASS  ' + name); }
	else { fail++; console.log('FAIL  ' + name); }
}

function walk(d, out) {
	let entries;
	try { entries = fs.readdirSync(d, { withFileTypes: true }); }
	catch (e) { return false; }
	for (const e of entries) {
		const p = path.join(d, e.name);
		if (e.isDirectory()) walk(p, out);
		else if (/\.map$/i.test(e.name) && !/TACTICS\.MM$/i.test(e.name)) out.push(p);
	}
	return true;
}

const maps = [];
let anyRoot = false;
for (const root of ROOTS) {
	if (walk(root, maps)) anyRoot = true;
}
ok(anyRoot, 'at least one map corpus found (ISO or extras)');

let bad = [];
for (const m of maps) {
	try { parseMap(m); } catch (e) { bad.push(path.basename(m) + ': ' + e.message); }
}
ok(bad.length === 0, 'all ' + maps.length + ' maps parse clean' + (bad.length ? ' — ' + bad.slice(0, 3).join(' | ') : ''));

/* ---- M01F ground truth (hand-verified during the RE session) ---- */
const m01f = maps.find((f) => /M01F\.MAP$/i.test(f));
ok(!!m01f, 'M01F.MAP located');
if (m01f) {
	const d = parseMap(m01f);
	ok(d.ver === 0x300 && d.w === 60 && d.h === 60, 'M01F: v0x300, 60x60');
	ok(Object.keys(d.classHist).length === 9, 'M01F: 9 terrain classes (byte2)');
	const codes = {};
	for (const t of d.tiles) codes[t.v & 7] = (codes[t.v & 7] || 0) + 1;
	ok(codes[1] === 1221 && codes[7] === 467, 'M01F: u16&7 code histogram (1221 ground-code-1 / 467 code-7)');
	ok(d.layers.length === 13, 'M01F: 13 layer entries (10 grids + 2 empty + stop)');
	const ones = d.layers[7], zeros = d.layers[9];
	const flat = (g) => g.reduce((n, row) => n + row.reduce((m, [c]) => m + c, 0), 0);
	ok(ones.length === 60 && flat(ones) === 3600, 'M01F: L07 is the all-ones grid');
	ok(zeros.length === 60 && flat(zeros) === 3600, 'M01F: L09 is the all-zeros grid');
	// masks A (L00/2/3/4/8) identical, B (L01/5/6) identical
	const sig = (g) => JSON.stringify(g);
	ok(sig(d.layers[0]) === sig(d.layers[8]) && sig(d.layers[1]) === sig(d.layers[6]),
		'M01F: layer copies identical (A: 0/2/3/4/8, B: 1/5/6)');
	// special marker cells found during RE: (14,47)=2 and (58,57)=3 in mask A
	const cell = (g, x, y) => { let rx = 0; for (const [c, v] of g[y]) { if (rx + c > x) return v; rx += c; } return 0; };
	ok(cell(d.layers[0], 14, 47) === 2 && cell(d.layers[0], 58, 57) === 3,
		'M01F: special domain cells (14,47)=2, (58,57)=3');
}

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nALL PASS');
process.exit(fail ? 1 : 0);
