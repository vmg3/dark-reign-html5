#!/usr/bin/env node
'use strict';
/*
 * test-art.js — keeps ART_THEMES (src/js/art_map.js) honest against the
 * filesystem. 2026-12-06 (z, D18b).
 *
 *   node scripts/test-art.js           # verify the table
 *   node scripts/test-art.js --write   # regenerate the table in place
 *
 * Compares every res_key defined in src/js/buildings/**.js against the
 * theme directories that exist under src/images/buildings/<theme>/<key>.
 * Exit 1 on drift (unless --write fixed it).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const MAP_FILE = path.join(SRC, 'js', 'art_map.js');

function resKeys() {
	const keys = new Set();
	const walk = (dir) => {
		for (const f of fs.readdirSync(dir)) {
			const p = path.join(dir, f);
			if (fs.statSync(p).isDirectory()) walk(p);
			else if (f.endsWith('.js')) {
				const m = fs.readFileSync(p, 'utf8').match(/^(\w+)\.res_key\s*=\s*'([^']+)';/m);
				if (m) keys.add(m[2]);
			}
		}
	};
	walk(path.join(SRC, 'js', 'buildings'));
	return [...keys].sort();
}

function actualTable() {
	const themes = fs.readdirSync(path.join(SRC, 'images', 'buildings'))
		.filter((t) => fs.statSync(path.join(SRC, 'images', 'buildings', t)).isDirectory())
		.sort();
	const out = {};
	for (const k of resKeys()) {
		out[k] = themes.filter((t) => fs.existsSync(path.join(SRC, 'images', 'buildings', t, k)));
	}
	return out;
}

function parseMapFile() {
	const src = fs.readFileSync(MAP_FILE, 'utf8');
	const m = src.match(/var ART_THEMES = \{([\s\S]*?)\n\};/);
	if (!m) throw new Error('ART_THEMES block not found in ' + MAP_FILE);
	return m[1];
}

function renderTable(table) {
	return Object.keys(table).sort().map((k) => `\t${k}: ${JSON.stringify(table[k])}`).join(',\n');
}

const write = process.argv.includes('--write');
const actual = actualTable();

if (write) {
	let src = fs.readFileSync(MAP_FILE, 'utf8');
	src = src.replace(/var ART_THEMES = \{[\s\S]*?\n\};/, 'var ART_THEMES = {\n' + renderTable(actual) + '\n};');
	fs.writeFileSync(MAP_FILE, src);
	console.log('art_map.js regenerated: ' + Object.keys(actual).length + ' keys');
	process.exit(0);
}

const baked = parseMapFile();
const drift = [];
const norm = (s) => s.replace(/[\s"]/g, '');
for (const k of Object.keys(actual)) {
	const want = JSON.stringify(actual[k]);
	const have = new RegExp(`\\b${k}\\s*:\\s*(\\[[^\\]]*\\])`).exec(baked);
	if (!have) drift.push(`${k}: MISSING from table (should be ${want})`);
	else if (norm(have[1]) !== norm(want)) drift.push(`${k}: table says ${have[1]}, filesystem says ${want}`);
}
const extra = [...baked.matchAll(/^\s*([a-z0-9_]+)\s*:/gim)].map((m) => m[1]).filter((k) => !actual[k]);
for (const k of extra) drift.push(`${k}: in table but no code defines this res_key`);

if (drift.length) {
	console.error('ART_THEMES DRIFTED from the filesystem:\n  ' + drift.join('\n  '));
	console.error('Fix: node scripts/test-art.js --write');
	process.exit(1);
}
console.log('ART_THEMES matches the filesystem (' + Object.keys(actual).length + ' keys) — all building art requests land on real directories');
