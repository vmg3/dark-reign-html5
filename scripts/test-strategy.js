#!/usr/bin/env node
// Test harness for StrategyAI's pure core (decide()).
// The engine adapter (tick/scan/execute) needs a live browser game; the
// decision core must be provable with node alone (D9 doctrine).
//
//   node scripts/test-strategy.js

var EconomyAI = require('../src/js/ai/economy.js');
var StrategyAI = require('../src/js/ai/strategy.js');

// strategy.js expects EconomyAI as a browser global — provide it
global.EconomyAI = EconomyAI;

var failures = 0;
function check(name, cond, detail)
{
	if (cond)
	{
		console.log('PASS  ' + name);
	}
	else
	{
		failures++;
		console.log('FAIL  ' + name + (detail ? '  — ' + detail : ''));
	}
}

// shared fixture: the default UCP + a small price table (proto costs are
// browser-side data; here we pin them so the tests are deterministic)
StrategyAI.ucp = StrategyAI._makeDefaultUCP();
var PRICES = {
	'Construction Rig': 1000,
	'Freighter': 600,
	'Spider Bike': 500,
	'Raider': 700,
	'Guardian': 900,
	'Exterminator': 1200
};

function state(overrides)
{
	var base = {
		counts: {},
		money: 100000,
		combat: 0,
		total_units: 0,
		threat_pos: null,
		prices: PRICES
	};
	for (var k in (overrides || {}))
	{
		base[k] = overrides[k];
	}
	return base;
}

// ---- 1. worker deficit -> build a rig first (priority 30) -----------------
var d = StrategyAI.decide(state());
check('empty base builds a Construction Rig first',
	d.actions.length === 1 && d.actions[0].type === 'build' && d.actions[0].item === 'Construction Rig',
	JSON.stringify(d.actions));

// ---- 2. quota met -> next tier (freighters), army follows -----------------
d = StrategyAI.decide(state({ counts: { 'Construction Rig': 1 } }));
check('rig done -> builds a Freighter (priority 20)',
	d.actions.length === 1 && d.actions[0].item === 'Freighter',
	JSON.stringify(d.actions));

d = StrategyAI.decide(state({ counts: { 'Construction Rig': 1, 'Freighter': 2 } }));
check('eco quoted -> army tier (Spider Bike / Raider, priority 10)',
	d.actions.length === 1 && (d.actions[0].item === 'Spider Bike' || d.actions[0].item === 'Raider'),
	JSON.stringify(d.actions));

// ---- 3. unaffordable intent falls through to the next affordable one ------
d = StrategyAI.decide(state({ counts: { 'Construction Rig': 1, 'Freighter': 2 }, money: 600 }));
check('poor -> skips costly tiers, builds what it can afford',
	d.actions.length === 1 && PRICES[d.actions[0].item] <= 600,
	JSON.stringify(d.actions));

// ---- 4. army threshold flips posture to attack (no build while attacking) -
d = StrategyAI.decide(state({ combat: StrategyAI.ATTACK_ARMY_SIZE }));
check('army at threshold -> attack action, no build',
	d.actions.length === 1 && d.actions[0].type === 'attack',
	JSON.stringify(d.actions));

d = StrategyAI.decide(state({ combat: StrategyAI.ATTACK_ARMY_SIZE - 1 }));
check('one short of threshold -> keeps building',
	d.actions.length === 1 && d.actions[0].type === 'build',
	JSON.stringify(d.actions));

// ---- 5. threat at the gate outranks everything, even a big army -----------
d = StrategyAI.decide(state({ combat: 10, threat_pos: { x: 60, y: 100 } }));
check('threat -> defend action wins over attack and build',
	d.actions.length === 1 && d.actions[0].type === 'defend' && d.actions[0].pos.x === 60,
	JSON.stringify(d.actions));

// ---- 6. RATIO tier scales with total army size ----------------------------
d = StrategyAI.decide(state({ counts: { 'Construction Rig': 1, 'Freighter': 2, 'Spider Bike': 2, 'Raider': 2 }, total_units: 10 }));
check('ratio tier scales (10 units -> want Guardians/Exterminators)',
	d.actions.length === 1 && (d.actions[0].item === 'Guardian' || d.actions[0].item === 'Exterminator'),
	JSON.stringify(d.actions));

// ---- 7. decide() never crashes on sparse state -----------------------------
d = StrategyAI.decide({});
check('empty state -> no crash, no actions', d.actions.length === 0, JSON.stringify(d.actions));

d = StrategyAI.decide(null);
check('null state -> no crash', d.actions.length === 0, JSON.stringify(d.actions));

// ---- 8. spec-violation tiers are reported, never fatal (D1) ---------------
var bad = EconomyAI.makeUCP('BAD', -1, -1, EconomyAI.parseAIP(
	'9, "Guardian", RATIO_TO_HAVE, 2;\n5, "Raider", NUMBER_TO_HAVE, 1;').lines);
StrategyAI.ucp = bad;
d = StrategyAI.decide(state({ total_units: 10 }));
check('mixed-type UCP: ratio tier skipped with error, lower tier still plans',
	d.errors.length > 0 && d.actions.length === 1 && d.actions[0].item === 'Raider',
	JSON.stringify({ errors: d.errors, actions: d.actions }));
StrategyAI.ucp = StrategyAI._makeDefaultUCP();

// ---- summary ---------------------------------------------------------------
console.log('');
if (failures)
{
	console.log(failures + ' FAILURE(S)');
	process.exit(1);
}
console.log('all decide() tests passed');
