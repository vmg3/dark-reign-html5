#!/usr/bin/env node
'use strict';
/*
 * Dark Reign — original scenario corpus test (2026-12-08, z).
 *
 * Runs scripts/scn-parse.js over Parker's ISO campaign extract and checks
 * the invariants the campaign port will stand on (Plan 2 groundwork).
 * The corpus is OUTSIDE the repo (default ../iso-extract relative to the
 * repo root); override with DR_SCENARIO_DIR.
 *
 *   node scripts/test-scn.js
 *
 * Verified facts of the corpus this suite encodes (see CAMPAIGN-NOTES.md):
 *   - 82 missions; mission dirs may hold MULTIPLE .END/.FSM — the SCN's
 *     own SetEnd/SetFSM calls name the right ones (filenames vary in
 *     case; the original FS was case-insensitive).
 *   - SetTeamSide runs 0-3 in the wild (3 = the M13T/Togran flavor;
 *     Auran's comments only document 0-2).
 *   - SpecialForces groups may list unit ids that live in the .MAP, not
 *     the .SCN — only SCN-defined ids are verifiable here.
 *
 * Exit code 1 on any failure. Zero deps, like the other suites.
 */
const fs = require('fs');
const path = require('path');
const { parseFile } = require('./scn-parse.js');

const REPO = path.join(__dirname, '..');
const SCENARIO = process.env.DR_SCENARIO_DIR ||
	path.join(REPO, '..', 'iso-extract', 'INSTALL', 'DATA', 'DARK', 'SCENARIO');

let pass = 0, fail = 0;
function ok(cond, name) {
	if (cond) { pass++; console.log('PASS  ' + name); }
	else { fail++; console.log('FAIL  ' + name); }
}

function walk(d, out) {
	for (const e of fs.readdirSync(d, { withFileTypes: true })) {
		const p = path.join(d, e.name);
		if (e.isDirectory()) walk(p, out);
		else out.push(p);
	}
	return out;
}

const dirListCache = new Map();
function dirList(d) {
	if (!dirListCache.has(d)) dirListCache.set(d, fs.readdirSync(d));
	return dirListCache.get(d);
}
/** Case-insensitive lookup — the ISO names are uppercase, the scripts reference lowercase. */
function findInDir(d, name) {
	const hit = dirList(d).find((f) => f.toLowerCase() === String(name).toLowerCase());
	return hit ? path.join(d, hit) : null;
}

/* ---- load the corpus, pairing .END/.FSM via each SCN's own references ---- */
const scnFiles = walk(SCENARIO, []).filter((f) => /\.scn$/i.test(f));
const missions = new Map(); // scn path -> {docs, endFiles:[], fsmFiles:[]}
for (const scn of scnFiles) {
	let doc;
	try { doc = parseFile(scn); } catch (e) { continue; }
	const dir = path.dirname(scn);
	const ends = new Set(), fsms = new Set();
	for (const t of doc.teams) {
		if (t.end) { const f = findInDir(dir, t.end); if (f) ends.add(f); }
		if (t.fsm) for (const name of t.fsm) { const f = findInDir(dir, name); if (f) fsms.add(f); }
	}
	missions.set(scn, { doc, ends: [...ends], fsms: [...fsms] });
}

/* ---- 1. corpus shape ---- */
ok(scnFiles.length === 82, '82 campaign .SCN files found (got ' + scnFiles.length + ')');
const mapMissing = scnFiles.filter((f) => {
	const hit = dirList(path.dirname(f)).some((n) =>
		n.toLowerCase() === path.basename(f).toLowerCase().replace(/\.scn$/, '.map'));
	return !hit;
});
ok(mapMissing.length === 0, 'every .SCN has a sibling .MAP (case-insensitive)' + (mapMissing.length ? ' — ' + mapMissing.map((f) => path.basename(f)).join(', ') : ''));

/* ---- 2. every file parses ---- */
let parseBad = [];
for (const scn of missions.keys()) {
	const m = missions.get(scn);
	for (const f of [scn, ...m.ends, ...m.fsms]) {
		try { parseFile(f); } catch (e) { parseBad.push(path.basename(f) + ': ' + e.message); }
	}
}
ok(parseBad.length === 0, 'all SCN/END/FSM parse (' + parseBad.length + ' bad)' + (parseBad.length ? ' — ' + parseBad.slice(0, 3).join(' | ') : ''));

/* ---- 3. per-SCN invariants ---- */
const scniBad = [];
for (const [scn, m] of missions) {
	const doc = m.doc;
	const probs = [];
	if (doc.version === null) probs.push('no version');
	if (!doc.terrain) probs.push('no terrain');
	if (doc.teams.length === 0) probs.push('no teams');
	for (const t of doc.teams) {
		if (![0, 1, 2, 3].includes(t.side)) probs.push('team ' + t.n + ' side ' + t.side);
		if (t.alliance && t.alliance.length !== 8) probs.push('team ' + t.n + ' alliance len ' + t.alliance.length);
	}
	for (const dft of doc.defaultTeams)
		if (!doc.teams.some((t) => t.n === dft)) probs.push('defaultTeam ' + dft + ' undefined');
	if (probs.length) scniBad.push(path.basename(scn) + ': ' + probs.join(', '));
}
ok(scniBad.length === 0, 'every SCN: terrain, version, teams, sides 0-3, alliance x8, defaultTeam defined' + (scniBad.length ? ' — ' + scniBad.slice(0, 3).join(' | ') : ''));

/* ---- 4. SetEnd / SetFSM references resolve ----
 * Known 1997 typo allowlist: M09F.SCN names M092/M093/M094.fsm (the F is
 * missing; the files on disc are M09F2/3/4.FSM). The original engine
 * fell back to the default FSM for the missing names — the port's
 * loader must replicate that graceful fallback, so the reference is
 * tolerated but kept visible here. Anything OUTSIDE this list fails.
 */
const FSM_TYPO_ALLOW = /^m09[0-9]\.fsm$/i; // M09F.SCN ships names missing the F (M092-M095.fsm)
const refBad = [];
for (const scn of missions.keys()) {
	const dir = path.dirname(scn);
	for (const t of missions.get(scn).doc.teams) {
		if (t.end && !findInDir(dir, t.end)) refBad.push(path.basename(scn) + ' end ' + t.end);
		if (t.fsm) for (const f of t.fsm)
			if (!findInDir(dir, f) && !(scn.endsWith('M09F.SCN') && FSM_TYPO_ALLOW.test(f)))
				refBad.push(path.basename(scn) + ' fsm ' + f);
	}
}
ok(refBad.length === 0, 'every SetEnd/SetFSM resolves next to its SCN (M09F typo allowlist)' + (refBad.length ? ' — ' + refBad.slice(0, 3).join(' | ') : ''));

/* ---- 5/6. special-forces + region cross-references ---- */
const sfBad = [], regionBad = [];
let mapDefinedSF = 0; // SF ids that are not in the .SCN — presumed .MAP-defined
for (const [scn, m] of missions) {
	const doc = m.doc;
	const groups = new Set(doc.specialForces.map((g) => g.id));
	const regions = new Set(doc.regions.map((r) => r.id));
	for (const g of doc.specialForces)
		for (const uid of g.units)
			if (doc.objectIds[uid] === undefined) mapDefinedSF++;
	for (const f of [...m.ends, ...m.fsms]) {
		let tree;
		try { tree = parseFile(f); } catch (e) { continue; }
		const scan = (items) => {
			for (const c of items || []) {
				if (c.name === 'TriggerSpecialForces' || c.name === 'GiveSpecialForces') {
					const [g, x] = c.args;
					if (!groups.has(g)) sfBad.push(path.basename(f) + ' unknown SF group ' + g);
					// Corpus semantics (verified M03F/M08I): Trigger = (group, region
					// to send them to; 0 = none); Give = (group, TEAM 0-8 to hand
					// the group to) — Give's second arg is a team, NOT a region.
					if (c.name === 'TriggerSpecialForces' && x !== undefined && x !== 0 && !regions.has(x))
						regionBad.push(path.basename(f) + ' unknown region ' + x);
					if (c.name === 'GiveSpecialForces' && x !== undefined && !(x >= 0 && x <= 8))
						regionBad.push(path.basename(f) + ' give-to-team out of range ' + x);
				}
				if (c.name === 'AdjustRegionPri' && !regions.has(c.args[0]))
					regionBad.push(path.basename(f) + ' AdjustRegionPri unknown region ' + c.args[0]);
				scan(c.block);
			}
		};
		for (const st of tree.states) {
			scan(st.actions);
			for (const cond of st.conditions) scan(cond.criteria);
		}
	}
}
ok(sfBad.length === 0, 'every Trigger/GiveSpecialForces names a group defined in its SCN' + (sfBad.length ? ' — ' + sfBad.slice(0, 3).join(' | ') : ''));
ok(regionBad.length === 0, 'every referenced region exists in its SCN' + (regionBad.length ? ' — ' + regionBad.slice(0, 3).join(' | ') : ''));
console.log('NOTE  ' + mapDefinedSF + ' special-forces unit ids are not in their .SCN (presumed .MAP-defined — verifiable once the map converter lands)');

/* ---- 7. M01F ground truth (hand-verified against the ISO) ---- */
const m01f = scnFiles.find((f) => /M01F\.SCN$/i.test(f));
ok(!!m01f, 'M01F.SCN located');
if (m01f) {
	const m = missions.get(m01f);
	const d = m.doc;
	const t0 = d.teams.find((t) => t.n === 0);
	const t1 = d.teams.find((t) => t.n === 1);
	ok(d.teams.length === 9, 'M01F: 9 teams');
	ok(t0 && t0.side === 0 && t0.credit === 4000, 'M01F team0: Freedom Guard, 4000 credits');
	ok(t0 && t0.alliance[0] === 2 && t0.alliance[1] === 0, 'M01F team0: allied with self(2), enemy team1(0)');
	ok(t1 && t1.fsm && t1.fsm.length === 3, 'M01F team1: FSM for easy/medium/hard');
	ok(JSON.stringify(d.regions.map((r) => r.id)) === JSON.stringify([1241, 1242, 1243]), 'M01F: regions 1241/1242/1243');
	const sf = Object.fromEntries(d.specialForces.map((g) => [g.id, g.units]));
	ok(sf[500] && sf[500][0] === 1239 && sf[501] && sf[501][0] === 1237 && sf[501][1] === 1235, 'M01F: SF groups 500=[1239], 501=[1237,1235]');
	ok(d.things.length === 856 && d.buildings.length === 52 && d.units.length === 12, 'M01F: 856 things / 52 buildings / 12 units');
	const fsmDoc = parseFile(m.fsms[0]);
	ok(fsmDoc.states.length === 4, 'M01F FSM: 4 states');
	ok(fsmDoc.states[1].actions.some((a) => a.name === 'TriggerSpecialForces' && a.args[0] === 500 && a.args[1] === 1242), 'M01F FSM: state 1 triggers SF 500 into region 1242');
}

/* ---- 8. default kill-all coverage ---- */
const noEnd = [...missions.values()].filter((m) => m.doc.teams.every((t) => !t.end)).length;
const someEnd = scnFiles.length - noEnd;
console.log('NOTE  kill-all default applies to ' + noEnd + ' missions with no SetEnd; ' + someEnd + ' carry .END trees');

console.log(fail ? '\n' + fail + ' FAILURE(S)' : '\nALL PASS');
process.exit(fail ? 1 : 0);
