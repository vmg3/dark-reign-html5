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

// ---- 9. D24b live mode: non-blocking waves & defense ----------------------
// Wave 1 already out fighting (combat=6, idle_combat=0) -> keeps building Wave 2!
d = StrategyAI.decide(state({ combat: 6, idle_combat: 0, counts: { 'Construction Rig': 1, 'Freighter': 2 } }));
check('live mode: active wave out (idle_combat=0) does NOT freeze production',
	d.actions.length === 1 && d.actions[0].type === 'build',
	JSON.stringify(d.actions));

// Wave ready (idle_combat=4) -> attacks AND keeps building in the same tick!
d = StrategyAI.decide(state({ combat: 4, idle_combat: 4, counts: { 'Construction Rig': 1, 'Freighter': 2 } }));
check('live mode: idle_combat at threshold attacks AND continues building',
	d.actions.some(function(a) { return a.type === 'attack'; }) &&
	d.actions.some(function(a) { return a.type === 'build'; }),
	JSON.stringify(d.actions));

// Under attack in live mode -> defends AND continues producing
d = StrategyAI.decide(state({ combat: 2, idle_combat: 2, threat_pos: { x: 60, y: 100 }, counts: { 'Construction Rig': 1, 'Freighter': 2 } }));
check('live mode: threat dispatches defend AND continues producing',
	d.actions.some(function(a) { return a.type === 'defend'; }) &&
	d.actions.some(function(a) { return a.type === 'build'; }),
	JSON.stringify(d.actions));

// ---- 10. D24b rig-driven base building (chooseBuilding) -------------------
var BLD_PRICES = {
	'Headquarter 1': 750,
	'Taelon Power Generator': 2000,
	'Water Launch Pad': 2500,
	'Training Facility': 1500,
	'Assembly Plant': 2000,
	'Plasma Turret': 1000
};
var BLD_CAN = {
	'Headquarter 1': true,
	'Taelon Power Generator': true,
	'Water Launch Pad': true,
	'Training Facility': true,
	'Assembly Plant': true,
	'Plasma Turret': true
};
function bldState(buildings, extra)
{
	var base = state({
		idle_combat: 0,
		has_idle_rig: true,
		buildings: buildings,
		building_in_progress: {},
		building_prices: BLD_PRICES,
		buildable_buildings: BLD_CAN,
		energy_low: false,
		energy_potential: 0,
		energy_current: 400
	});
	for (var k in (extra || {})) base[k] = extra[k];
	return base;
}

var bp = StrategyAI.chooseBuilding(bldState({}));
check('rig planner: empty base (fg1) builds Headquarter 1 first',
	bp && bp.build === 'Headquarter 1', JSON.stringify(bp));

bp = StrategyAI.chooseBuilding(bldState({ 'Headquarter 1': 1 }, { energy_low: true }));
check('rig planner: HQ up, 0 power -> builds Taelon Power Generator',
	bp && bp.build === 'Taelon Power Generator', JSON.stringify(bp));

// Generator exists & charging (energy_potential 1000 >= energy_current 600) -> no duplicate power plant!
bp = StrategyAI.chooseBuilding(bldState({ 'Headquarter 1': 1, 'Taelon Power Generator': 1 },
	{ energy_low: true, energy_potential: 1000, energy_current: 600 }));
check('rig planner: charging generator suppresses duplicate power plant -> builds Water Launch Pad',
	bp && bp.build === 'Water Launch Pad', JSON.stringify(bp));

bp = StrategyAI.chooseBuilding(bldState({ 'Headquarter 1': 1, 'Taelon Power Generator': 1, 'Water Launch Pad': 1 }));
check('rig planner: core eco up -> builds Training Facility',
	bp && bp.build === 'Training Facility', JSON.stringify(bp));

bp = StrategyAI.chooseBuilding(bldState({
	'Headquarter 1': 1, 'Taelon Power Generator': 1, 'Water Launch Pad': 1, 'Training Facility': 1
}));
check('rig planner: Training up -> builds Assembly Plant',
	bp && bp.build === 'Assembly Plant', JSON.stringify(bp));

// Full core base + Martel-style expansion -> 2nd Water Pad when free well exists
var expander = Object.create(StrategyAI);
expander.MAX_LAUNCH_PADS = 2;
expander.TARGET_TURRETS = 6;
var fullCore = {
	'Headquarter 1': 1, 'Taelon Power Generator': 1, 'Water Launch Pad': 1,
	'Training Facility': 1, 'Assembly Plant': 1, 'Plasma Turret': 4
};
bp = expander.chooseBuilding(bldState(fullCore, { has_free_well: true, money: 5000 }));
check('rig planner: rich expander builds 2nd Water Launch Pad near free well',
	bp && bp.build === 'Water Launch Pad', JSON.stringify(bp));

bp = expander.chooseBuilding(bldState(fullCore, { has_free_well: false, money: 5000 }));
check('rig planner: below TARGET_TURRETS builds Plasma Turret',
	bp && bp.build === 'Plasma Turret', JSON.stringify(bp));

// Critical saving: low money while needing Power holds combat spend, allows workers
d = StrategyAI.decide(bldState({ 'Headquarter 1': 1 }, {
	energy_low: true, money: 1200,
	counts: { 'Construction Rig': 1, 'Freighter': 2 }
}));
check('critical saving: holds combat units while saving for Power Generator',
	!d.actions.some(function(a) { return a.type === 'build'; }),
	JSON.stringify(d.actions));

// Unbuildable vs upgradable UCP fallthrough
d = StrategyAI.decide(state({
	idle_combat: 0,
	counts: { 'Construction Rig': 1 },
	buildable: { 'Freighter': false, 'Spider Bike': false, 'Raider': true },
	upgradable: { 'Freighter': false, 'Spider Bike': false, 'Raider': false }
}));
check('locked non-upgradable tier (no Assembly yet) falls through to unlocked Raider',
	d.actions.some(function(a) { return a.type === 'build' && a.item === 'Raider'; }),
	JSON.stringify(d.actions));

d = StrategyAI.decide(state({
	idle_combat: 0,
	counts: { 'Construction Rig': 1, 'Freighter': 2, 'Spider Bike': 2, 'Raider': 2, 'Guardian': 40 },
	total_units: 12,
	buildable: { 'Exterminator': false, 'Guardian': true },
	upgradable: { 'Exterminator': true }
}));
check('upgrade-gated Exterminator still picked when upgradable=true (triggers _tryUpgradeFor)',
	d.actions.some(function(a) { return a.type === 'build' && a.item === 'Exterminator'; }),
	JSON.stringify(d.actions));

// ---- 11. D24b regression: orderAttack passes {type:'object', objid} -------
var desc = StrategyAI._makeTarget({ uid: 42, is_building: true });
check('_makeTarget wraps game object into WeaponHolder target descriptor',
	desc && desc.type === 'object' && desc.objid === 42, JSON.stringify(desc));

// ---- summary ---------------------------------------------------------------
console.log('');
if (failures)
{
	console.log(failures + ' FAILURE(S)');
	process.exit(1);
}
console.log('all decide() tests passed');
