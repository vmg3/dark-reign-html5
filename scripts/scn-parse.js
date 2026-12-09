#!/usr/bin/env node
'use strict';
/*
 * Dark Reign — original .SCN / .END / .FSM parser (2026-12-08, z).
 *
 * Plan 2 groundwork (Parker approved plan 1 then 2 — the ISO campaign
 * port). The spec is Auran's own docs from Parker's info kit
 * (../INFO-KIT-TE-AIP.md, digested from te.pdf + aipmanual.pdf): the
 * .scn team blocks, end-condition trees and AI FSM files all follow one
 * call/block grammar. This tool parses that grammar generically and
 * layers light semantics per file type.
 *
 *   node scripts/scn-parse.js <file.scn|file.end|file.fsm>          summary
 *   node scripts/scn-parse.js <file> --json                          full dump
 *   node scripts/scn-parse.js --all <iso SCENARIO dir>               parse sweep
 *
 * Grammar notes (verified against all 82 ISO missions):
 *   - ';' to end-of-line is a comment; CRLF line endings; braces nest.
 *   - Calls: Name(args) optionally followed by '{ body }' where body is
 *     more calls or BARE NUMBERS (special-forces unit ids, criteria id
 *     lists — CritDestroyUnit () { 103 101 99 }).
 *   - .scn: SetVersion/SetDefaultTerrain/SetTechLevel/SetTeam(n){...}/
 *     SetDefaultTeam/AddThingAt/AddBuildingAt/AddDamagedBuildingAt/
 *     PutUnitAt/AddWaypoint/DefineRegion(id r x1 y1 x2 y2 — PIXELS,
 *     tile = 24px)/DefineSpecialForces(id team){unit ids}/
 *     SetSOrderTrail(id Local Loop Forward)/SetSOrderAutoMove(id n)/
 *     SetTactAI(id pursuit tolerance independence).
 *   - .end: DefineEndCondTree(timeLimit){ DefineCondState(){ actions;
 *     DefineCondition(a b c d "msg.txt"){ criteria tree } } }.
 *     NO end file at all = the default: kill all non-allies to win.
 *   - .fsm: DefineAICondTree(){ DefineCondState(){ conditions;
 *     SetAIPFile(f.aip)/TriggerSpecialForces(group region)/
 *     AdjustRegionPri(...)/SetAlliance(...)/BonusCredits(...) } }.
 *
 * Exit code 1 on any parse error (unclosed brace, stray token) so the
 * sweep mode can gate.
 */
const fs = require('fs');
const path = require('path');

/* ------------------------------------------------------------------ */
/* generic grammar: text -> array of calls                             */

function tokenize(text) {
	// ';' comments run to end of line; quoted strings may contain ';'.
	const toks = [];
	let i = 0;
	while (i < text.length) {
		const c = text[i];
		if (c === ';') {
			while (i < text.length && text[i] !== '\n') i++;
			continue;
		}
		if (c === '"') {
			// Strings never span lines (corpus never needs it), so a stray
			// quote can't eat the rest of the file.
			let j = i + 1;
			while (j < text.length && text[j] !== '"' && text[j] !== '\n') j++;
			toks.push({ t: 'str', v: text.slice(i + 1, j) });
			i = (text[j] === '"') ? j + 1 : j;
			continue;
		}
		if (/\s/.test(c)) { i++; continue; }
		if (c === '{' || c === '}') { toks.push({ t: c }); i++; continue; }
		if (c === '(' || c === ')') { toks.push({ t: c }); i++; continue; }
		if (/[A-Za-z_]/.test(c)) {
			let j = i;
			// The 4th DefineCondition arg is an unquoted message tag that may
			// carry punctuation: You're_in_for_it_now!, Oh_well,_you_can't...
			// M09I1.FSM even has defen") — a quote INSIDE a name (original
			// 1997 typo). A leading quote still lexes as a string; a quote
			// after name chars is just part of the name, like the engine did.
			while (j < text.length && /[A-Za-z0-9_.,'!"]/.test(text[j])) j++;
			toks.push({ t: 'name', v: text.slice(i, j) });
			i = j;
			continue;
		}
		if (c === '-' || /[0-9.]/.test(c)) {
			let j = i + 1;
			while (j < text.length && /[0-9.]/.test(text[j])) j++;
			toks.push({ t: 'num', v: parseFloat(text.slice(i, j)) });
			i = j;
			continue;
		}
		throw new Error('stray character ' + JSON.stringify(c) + ' at offset ' + i);
	}
	return toks;
}

/** One call: { name, args: [str|num|name], list: [num]|null, block: [call]|null } */
function parseCalls(toks) {
	let pos = 0;
	function parseBlock() {
		const items = [];
		if (toks[pos] === undefined || toks[pos].t !== '{')
			throw new Error('expected { at token ' + pos);
		pos++;
		while (true) {
			const tk = toks[pos];
			if (tk === undefined) throw new Error('unbalanced { — hit end of file');
			if (tk.t === '}') { pos++; return items; }
			if (tk.t === 'num') { items.push({ bare: tk.v }); pos++; continue; }
			if (tk.t === 'name') { items.push(parseCall()); continue; }
			throw new Error('unexpected ' + tk.t + ' in block at token ' + pos);
		}
	}
	function parseCall() {
		const name = toks[pos].v;
		pos++;
		if (toks[pos] === undefined || toks[pos].t !== '(')
			throw new Error('expected ( after ' + name + ' at token ' + pos);
		pos++;
		const args = [];
		while (true) {
			const tk = toks[pos];
			if (tk === undefined) throw new Error('unbalanced ( in ' + name);
			if (tk.t === ')') { pos++; break; }
			args.push(tk.t === 'str' ? tk.v : (tk.t === 'num' ? tk.v : tk.v));
			pos++;
		}
		const call = { name, args };
		if (toks[pos] && toks[pos].t === '{') {
			const items = parseBlock();
			// Bare-number bodies are id lists; call bodies nest.
			if (items.length && items.every((it) => it.bare !== undefined)) {
				call.list = items.map((it) => it.bare);
			} else {
				call.block = items;
			}
		}
		return call;
	}
	const out = [];
	while (pos < toks.length) {
		if (toks[pos].t !== 'name')
			throw new Error('expected a call at token ' + pos + ' (got ' + toks[pos].t + ')');
		out.push(parseCall());
	}
	return out;
}

function loadTree(file) {
	const raw = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
	return parseCalls(tokenize(raw));
}

/* ------------------------------------------------------------------ */
/* semantics                                                           */

function byName(calls, name) { return calls.filter((c) => c.name === name); }
function first(calls, name) { return calls.find((c) => c.name === name) || null; }
function nums(call) { return call ? call.args.filter((a) => typeof a === 'number') : []; }

function semanticScn(calls) {
	const doc = {
		type: 'scn',
		version: null, terrain: null, techLevel: null,
		defaultTeams: [],      // SetDefaultTeam sequence — placements belong
		                    // to the LAST default team seen (grammar state)
		currentTeam: null,
		teams: [],
		regions: [],        // {id, shape, x1,y1,x2,y2} in PIXELS (tile = 24px)
		specialForces: [],  // {id, team, units:[unit ids]}
		things: [],         // scenery: trees, rubble...
		buildings: [],      // {id, proto, x, y, marker, damagedPct?}
		units: [],          // {id, proto, x, y}
		waypoints: [],      // {unit, mode, x, y, z}
		orders: { trail: [], autoMove: [], tactAI: [] },
		objectIds: {},      // id -> proto, for cross-file checks
	};
	for (const c of calls) {
		switch (c.name) {
			case 'SetVersion': doc.version = c.args[0]; break;
			case 'SetDefaultTerrain': doc.terrain = c.args[0]; break;
			case 'SetTechLevel': doc.techLevel = c.args[0]; break;
			case 'SetDefaultTeam': doc.defaultTeams.push(c.args[0]); doc.currentTeam = c.args[0]; break;
			case 'SetTeam': {
				const t = { n: c.args[0], side: null, group: null, credit: null, cpuLoad: null,
					startLocation: null, end: null, fsm: null, alliance: null };
				for (const b of c.block || []) {
					switch (b.name) {
						case 'SetTeamSide': t.side = b.args[0]; break;
						case 'SetGroup': t.group = b.args[0]; break;
						case 'SetCredit': t.credit = b.args[0]; break;
						case 'SetCPULoad': t.cpuLoad = b.args[0]; break;
						case 'SetStartLocation': t.startLocation = nums(b); break;
						case 'SetEnd': t.end = b.args[0]; break;
						case 'SetFSM': t.fsm = b.args; break;
						case 'SetAlliance': t.alliance = nums(b); break;
					}
				}
				doc.teams.push(t);
				break;
			}
			case 'DefineRegion': {
				const [id, shape, ...xy] = c.args;
				doc.regions.push({ id, shape, x1: xy[0], y1: xy[1], x2: xy[2], y2: xy[3] });
				break;
			}
			case 'DefineSpecialForces': {
				const [id, team] = nums(c);
				doc.specialForces.push({ id, team, units: c.list || [] });
				break;
			}
			case 'AddThingAt':
				doc.things.push({ id: c.args[0], proto: c.args[1], x: c.args[2], y: c.args[3], team: doc.currentTeam });
				break;
			case 'AddBuildingAt':
				doc.buildings.push({ id: c.args[0], proto: c.args[1], x: c.args[2], y: c.args[3], marker: c.args[4], team: doc.currentTeam });
				break;
			case 'AddDamagedBuildingAt':
				doc.buildings.push({ id: c.args[0], proto: c.args[1], x: c.args[2], y: c.args[3], marker: c.args[4], damagedPct: c.args[5], team: doc.currentTeam });
				break;
			case 'PutUnitAt':
				doc.units.push({ id: c.args[0], proto: c.args[1], x: c.args[2], y: c.args[3], team: doc.currentTeam });
				break;
			case 'AddWaypoint':
				doc.waypoints.push({ unit: c.args[0], mode: c.args[1], x: c.args[2], y: c.args[3], z: c.args[4] });
				break;
			case 'SetSOrderTrail': doc.orders.trail.push({ id: c.args[0], args: c.args.slice(1) }); break;
			case 'SetSOrderAutoMove': doc.orders.autoMove.push({ id: c.args[0], on: c.args[1] }); break;
			case 'SetTactAI': doc.orders.tactAI.push({ id: c.args[0], pursuit: c.args[1], tolerance: c.args[2], independence: c.args[3] }); break;
		}
	}
	for (const o of [...doc.units, ...doc.buildings, ...doc.things])
		doc.objectIds[o.id] = o.proto;
	return doc;
}

/** Shared shape for .end (DefineEndCondTree) and .fsm (DefineAICondTree). */
function semanticCondTree(calls, type) {
	const rootName = type === 'end' ? 'DefineEndCondTree' : 'DefineAICondTree';
	const root = first(calls, rootName);
	if (!root) throw new Error('no ' + rootName + ' found');
	const doc = {
		type,
		timeLimit: type === 'end' ? root.args[0] : null,
		states: [],
	};
	// States live inside the tree's block: DefineEndCondTree(0){ DefineCondState(){...} }.
	const stateCalls = ((root.block || []).filter((c) => c.name === 'DefineCondState'));
	for (const st of stateCalls.length ? stateCalls : byName(calls, 'DefineCondState')) {
		const state = { actions: [], conditions: [] };
		for (const item of st.block || []) {
			if (item.name === 'DefineCondition') {
				state.conditions.push({ args: item.args, msg: item.args[4] || null, criteria: item.block || [] });
			} else {
				state.actions.push(item);
			}
		}
		doc.states.push(state);
	}
	return doc;
}

function detect(file, calls) {
	if (calls.some((c) => c.name === 'DefineEndCondTree')) return 'end';
	if (calls.some((c) => c.name === 'DefineAICondTree')) return 'fsm';
	if (calls.some((c) => c.name === 'SetTeam')) return 'scn';
	// Fall back to extension for empty trees.
	return /\.end$/i.test(file) ? 'end' : /\.fsm$/i.test(file) ? 'fsm' : 'scn';
}

function parseFile(file) {
	const calls = loadTree(file);
	const kind = detect(file, calls);
	if (kind === 'scn') return semanticScn(calls);
	return semanticCondTree(calls, kind);
}

/* ------------------------------------------------------------------ */
/* output                                                              */

function summary(doc) {
	if (doc.type === 'scn') {
		console.log('SCN: version ' + doc.version + ', terrain ' + doc.terrain + ', techLevel ' + doc.techLevel);
		console.log('teams: ' + doc.teams.length + ' (default: ' + doc.defaultTeams.join(', ') + ')');
		for (const t of doc.teams) {
			console.log('  team ' + t.n + ' side ' + t.side + ' credit ' + t.credit +
				' end=' + (t.end || '(default kill-all)') +
				' fsm=' + (t.fsm ? t.fsm.join('/') : '-') +
				' alliance=[' + (t.alliance || []).join(' ') + ']');
		}
		console.log('regions: ' + doc.regions.length + '  specialForces: ' + doc.specialForces.length +
			'  things: ' + doc.things.length + '  buildings: ' + doc.buildings.length +
			'  units: ' + doc.units.length + '  waypoints: ' + doc.waypoints.length);
		for (const sf of doc.specialForces)
			console.log('  SF ' + sf.id + ' team ' + sf.team + ' units [' + sf.units.join(' ') + ']');
	} else {
		console.log(doc.type.toUpperCase() + ': ' + doc.states.length + ' states' +
			(doc.timeLimit !== null ? ', timeLimit ' + doc.timeLimit : ''));
		for (let i = 0; i < doc.states.length; i++) {
			const st = doc.states[i];
			const acts = st.actions.map((a) => a.name + '(' + a.args.join(' ') + ')').join('; ');
			const conds = st.conditions.map((c) =>
				'DefineCondition(' + c.args.slice(0, 4).join(' ') + (c.msg ? ' "' + c.msg + '"' : '') + ') ' +
				(criteriaNames(c.criteria).join('+') || '(no criteria)'));
			console.log('  state ' + i + ':');
			if (acts) console.log('    actions: ' + acts);
			for (const c of conds) console.log('    when: ' + c);
		}
	}
}

function criteriaNames(criteria, depth) {
	depth = depth || 0;
	const out = [];
	for (const c of criteria) {
		if (depth > 4) { out.push('...'); break; }
		out.push(c.name + (c.block && c.block.length ? '{' + criteriaNames(c.block, depth + 1).join('+') + '}' : ''));
	}
	return out;
}

/* ------------------------------------------------------------------ */
/* main                                                                */

function main() {
	const argv = process.argv.slice(2);
	if (argv[0] === '--all') {
		const dir = argv[1];
		if (!dir) { console.error('usage: scn-parse.js --all <SCENARIO dir>'); process.exit(2); }
		let files = 0, bad = 0;
		const walk = (d) => {
			for (const e of fs.readdirSync(d, { withFileTypes: true })) {
				const p = path.join(d, e.name);
				if (e.isDirectory()) walk(p);
				else if (/\.(scn|end|fsm)$/i.test(e.name)) {
					files++;
					try { parseFile(p); }
					catch (err) { bad++; console.log('FAIL ' + p + ': ' + err.message); }
				}
			}
		};
		walk(dir);
		console.log('parsed ' + (files - bad) + '/' + files + ' files clean');
		process.exit(bad ? 1 : 0);
	}
	const file = argv[0];
	if (!file) { console.error('usage: scn-parse.js <file> [--json] | --all <dir>'); process.exit(2); }
	const doc = parseFile(file);
	if (argv.includes('--json')) console.log(JSON.stringify(doc, null, '\t'));
	else summary(doc);
}

if (require.main === module) main();
module.exports = { parseFile, loadTree, tokenize, parseCalls };
