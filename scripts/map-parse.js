#!/usr/bin/env node
'use strict';
/*
 * Dark Reign — original .MAP binary parser (2026-12-08, z).
 *
 * Plan 2 groundwork, companion to scripts/scn-parse.js. Format fully
 * decoded — see MAP-FORMAT.md (header + 6-byte tile records + the
 * 16-layer RLE tail). Verified against all 97 known maps.
 *
 *   node scripts/map-parse.js <file.map>              summary
 *   node scripts/map-parse.js <file.map> --json       full dump
 *   node scripts/map-parse.js --all <root>            sweep + invariants
 *
 * The --all mode gates on the invariants the loader proved:
 *   - every tile row of every layer's RLE sums to exactly width
 *   - the tail payload is consumed to the last byte
 *   - byte2 terrain class fits in 5 bits
 * Exit code 1 on any failure.
 */
const fs = require('fs');
const path = require('path');

function parseMap(file) {
	const d = fs.readFileSync(file);
	if (d.length < 20 || d[0] !== 0x4d || d[1] !== 0x41 || d[2] !== 0x50 || d[3] !== 0x5f)
		throw new Error('bad magic (not MAP_)');
	const ver = d.readUInt32LE(4);
	const w = d.readUInt32LE(8);
	const h = d.readUInt32LE(12);
	const word4 = d.readUInt32LE(16);
	const N = w * h;
	const tilesEnd = 20 + N * 6;
	if (d.length < tilesEnd) throw new Error('file shorter than tile array');

	// --- tile records (v0x300: raw 6-byte cells) ---
	const tiles = new Array(N);
	const classHist = {};
	for (let i = 0; i < N; i++) {
		const o = 20 + i * 6;
		const v = d[o] | (d[o + 1] << 8);
		const c = d[o + 2];
		if (c > 0x1f) throw new Error('tile ' + i + ': terrain class ' + c + ' overflows 5 bits');
		tiles[i] = { v, c };
		classHist[c] = (classHist[c] || 0) + 1;
	}

	// --- tail: intro + gate + up to 16 RLE layers ---
	const tail = d.slice(tilesEnd);
	if (tail.length < 20) throw new Error('tail missing');
	const intro = [tail.readUInt32LE(0), tail.readUInt32LE(4), tail.readUInt32LE(8)];
	const gate = tail.readUInt32LE(12);
	if (gate !== 2) throw new Error('tail gate is ' + gate + ', expected 2');
	const payloadSize = intro[2];
	if (tail.length - 12 !== payloadSize)
		throw new Error('payload size says ' + payloadSize + ', have ' + (tail.length - 12));

	let o = 16;
	const layers = [];
	for (let L = 0; L < 16 && o + 8 <= tail.length; L++) {
		const flag = tail.readUInt32LE(o);
		const rows = tail.readUInt32LE(o + 4);
		o += 8;
		if (flag === 0) { layers.push([]); continue; }
		if (rows !== h) throw new Error('layer ' + L + ': rows ' + rows + ' != height ' + h);
		const grid = [];
		for (let r = 0; r < rows; r++) {
			const runlen = tail.readUInt32LE(o); o += 4;
			const row = [];
			let sum = 0;
			for (let k = 0; k + 1 < runlen; k += 2) {
				const c = tail.readUInt16LE(o + k * 2);
				const v = tail.readUInt16LE(o + k * 2 + 2);
				row.push([c, v]);
				sum += c;
			}
			o += runlen * 2;
			if (sum !== w)
				throw new Error('layer ' + L + ' row ' + r + ': RLE sums to ' + sum + ', expected ' + w);
			grid.push(row);
		}
		layers.push(grid);
	}
	if (o !== tail.length)
		throw new Error('tail not fully consumed: ' + o + ' of ' + tail.length);

	return { ver, w, h, word4, tiles, classHist, layers };
}

function summary(doc, name) {
	const distinct = Object.keys(doc.classHist).length;
	console.log(name + ': v' + doc.ver.toString(16) + ' ' + doc.w + 'x' + doc.h +
		' const=' + doc.word4 + ' classes=' + distinct);
	const tileHist = {};
	for (const t of doc.tiles) {
		const key = t.v & 7; // low-3-bit passability/type code
		tileHist[key] = (tileHist[key] || 0) + 1;
	}
	console.log('  u16&7 codes:', Object.entries(tileHist).sort((a, b) => b[1] - a[1]).slice(0, 5)
		.map(([k, v]) => k + ':' + v).join(' '));
	doc.layers.forEach((g, i) => {
		if (!g.length) { console.log('  L' + i + ': empty'); return; }
		const vals = {};
		for (const row of g) for (const [c, v] of row) vals[v] = (vals[v] || 0) + c;
		const top = Object.entries(vals).sort((a, b) => b[1] - a[1]).slice(0, 4)
			.map(([k, v]) => v + '×' + k).join(' ');
		console.log('  L' + i + ': ' + g.length + ' rows, values ' + top);
	});
}

function main() {
	const argv = process.argv.slice(2);
	if (argv[0] === '--all') {
		const root = argv[1];
		if (!root) { console.error('usage: map-parse.js --all <dir>'); process.exit(2); }
		let files = 0, bad = 0;
		const walk = (dir) => {
			for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
				const p = path.join(dir, e.name);
				if (e.isDirectory()) walk(p);
				else if (/\.map$/i.test(e.name)) {
					files++;
					try { parseMap(p); } catch (err) { bad++; console.log('FAIL ' + p + ': ' + err.message); }
				}
			}
		};
		walk(root);
		console.log('parsed ' + (files - bad) + '/' + files + ' maps clean');
		process.exit(bad ? 1 : 0);
	}
	const file = argv[0];
	if (!file) { console.error('usage: map-parse.js <file.map> [--json] | --all <dir>'); process.exit(2); }
	const doc = parseMap(file);
	if (argv.includes('--json')) {
		console.log(JSON.stringify({
			ver: doc.ver, width: doc.w, height: doc.h, const4: doc.word4,
			tiles: doc.tiles, layers: doc.layers,
		}));
	} else summary(doc, path.basename(file));
}

if (require.main === module) main();
module.exports = { parseMap };
