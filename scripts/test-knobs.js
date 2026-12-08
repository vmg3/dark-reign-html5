#!/usr/bin/env node
// Suite #8 — AIKnobs (the enemy brain's knob surface).
// Proves: presets load through the real BUCS parser, 'radec' is
// byte-for-byte the pre-knobs behaviour, and presets measurably change
// what StrategyAI.decide() does with identical inputs.
//
//   node scripts/test-knobs.js

global.PLAYER_HUMAN = 1;
global.PLAYER_COMPUTER1 = 2;

var EconomyAI = require('../src/js/ai/economy.js');
global.EconomyAI = EconomyAI;
var StrategyAI = require('../src/js/ai/strategy.js');
var AIKnobs = require('../src/js/ai/knobs.js');

var failures = 0;
function check(name, cond, detail)
{
	if (cond)
		console.log('PASS  ' + name);
	else
	{
		failures++;
		console.log('FAIL  ' + name + (detail ? '  — ' + detail : ''));
	}
}

var PRICES = {
	'Construction Rig': 1000, 'Freighter': 600, 'Spider Bike': 500,
	'Raider': 700, 'Guardian': 900, 'Exterminator': 1200
};
function state(overrides)
{
	var base = { counts: {}, money: 100000, combat: 0, total_units: 0, threat_pos: null, prices: PRICES };
	for (var k in (overrides || {})) base[k] = overrides[k];
	return base;
}
function firstBuild(brain, s)
{
	brain.ucp = brain.ucp; // (no-op; kept for clarity)
	var d = brain.decide(s);
	return (d.actions[0] && d.actions[0].type === 'build') ? d.actions[0].item : null;
}

/* ---- 1. every preset loads through the real parser ---- */
var list = AIKnobs.list();
check('five presets defined', list.length === 5 &&
	list.indexOf('recruit') !== -1 && list.indexOf('togra') !== -1,
	'got: ' + list.join(','));

var loaded = [];
list.forEach(function(name) {
	var brain = Object.create(StrategyAI);
	try { AIKnobs.apply(brain, name); loaded.push(name); }
	catch (e) { check('preset ' + name + ' applies', false, e.message); }
});
check('all presets apply', loaded.length === 5, 'loaded: ' + loaded.join(','));

/* ---- 2. 'radec' is byte-for-byte the pre-knobs behaviour ---- */
var fresh = Object.create(StrategyAI);
fresh._run = 0;
var baselineUcp = fresh._makeDefaultUCP();
var brain = Object.create(StrategyAI);
AIKnobs.apply(brain, 'radec');
check('radec TICK_RUNS/DEFEND_RADIUS/ATTACK_ARMY_SIZE/START_MONEY match shipped constants',
	brain.TICK_RUNS === 100 && brain.DEFEND_RADIUS === 12 &&
	brain.ATTACK_ARMY_SIZE === 4 && brain.START_MONEY === 15000);
check('radec UCP equals the shipped default build program',
	JSON.stringify(brain.ucp.lines) === JSON.stringify(baselineUcp.lines));

/* ---- 3. knobs measurably change decisions (same inputs!) ---- */
// attack threshold: combat 3 attacks under trilkin/togra, not under radec/recruit
function attacksAt(brain, combat) { return brain.decide(state({ combat: combat })).actions[0].type === 'attack'; }
check('combat=3: trilkin attacks, radec does not',
	attacksAt(Object.create(StrategyAI) && (function(){ var b = Object.create(StrategyAI); AIKnobs.apply(b, 'trilkin'); return b; })(), 3) === true &&
	attacksAt((function(){ var b = Object.create(StrategyAI); AIKnobs.apply(b, 'radec'); return b; })(), 3) === false);
check('combat=7: recruit still building, togra already waved',
	attacksAt((function(){ var b = Object.create(StrategyAI); AIKnobs.apply(b, 'recruit'); return b; })(), 7) === false &&
	attacksAt((function(){ var b = Object.create(StrategyAI); AIKnobs.apply(b, 'togra'); return b; })(), 7) === true);

// personality: same empty base, different opening build under martel (eco tilt)
// — martel wants 3 freighters vs radec's 2, so the SECOND build decision differs.
function buildOrder(name, n)
{
	var b = Object.create(StrategyAI);
	AIKnobs.apply(b, name);
	var counts = {}, out = [];
	for (var i = 0; i < n; ++i)
	{
		var item = firstBuild(b, state({ counts: counts, total_units: i }));
		out.push(item);
		if (item) counts[item] = (counts[item] || 0) + 1;
	}
	return out;
}
var radecOpen = buildOrder('radec', 4);
var martelOpen = buildOrder('martel', 4);
check('personality: martel opening differs from radec (eco tilt)',
	JSON.stringify(radecOpen) !== JSON.stringify(martelOpen),
	'radec=' + radecOpen.join(',') + ' martel=' + martelOpen.join(','));

// recruit is thinner: never plans an Exterminator in the opening
var recruitOpen = buildOrder('recruit', 6);
check('personality: recruit opening has no Exterminator',
	recruitOpen.indexOf('Exterminator') === -1, recruitOpen.join(','));

/* ---- 4. current tracking + restore semantics ---- */
AIKnobs.apply(brain, 'togra');
check('current tracks last applied', AIKnobs.current === 'togra');
AIKnobs.apply(brain, 'radec');
check('re-apply restores baseline constants',
	brain.ATTACK_ARMY_SIZE === 4 && brain.TICK_RUNS === 100);

var threw = false;
try { AIKnobs.apply(brain, 'nope'); } catch (e) { threw = true; }
check('unknown preset throws', threw);

/* ---- 5. dual-brain independence (AI-vs-AI spectate mode) ---- */
var sideA = Object.create(StrategyAI), sideB = Object.create(StrategyAI);
AIKnobs.apply(sideA, 'martel');
AIKnobs.apply(sideB, 'trilkin');
check('two brains: presets do not bleed (constants independent)',
	sideA.ATTACK_ARMY_SIZE === 5 && sideA.DEFEND_RADIUS === 18 &&
	sideB.ATTACK_ARMY_SIZE === 3 && sideB.DEFEND_RADIUS === 10 &&
	sideA.TICK_RUNS === 100 && sideB.TICK_RUNS === 60);
check('two brains: separate UCP objects',
	sideA.ucp !== sideB.ucp && sideA.ucp.lines !== sideB.ucp.lines);
check('two brains: same state, different verdicts',
	JSON.stringify(sideA.decide(state({ combat: 4, counts: {}, total_units: 4 })).actions) !==
	JSON.stringify(sideB.decide(state({ combat: 4, counts: {}, total_units: 4 })).actions));
check('building personality knobs differ: martel fortifies more than trilkin/recruit',
	sideA.TARGET_TURRETS > sideB.TARGET_TURRETS && sideA.MAX_LAUNCH_PADS === 2 &&
	AIKnobs.presets.recruit.constants.TARGET_TURRETS < AIKnobs.presets.martel.constants.TARGET_TURRETS);

console.log(failures ? '\n' + failures + ' FAILURE(S)' : '\nALL PASS');
process.exit(failures ? 1 : 0);
