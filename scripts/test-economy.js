#!/usr/bin/env node
// Test harness for the AIP-style economy planner.
// Runs the planner against the REAL 1997 AIP plaintext from the iso extract
// (the reference spec), plus a few synthetic spec-violation cases.
//
//   node scripts/test-economy.js [path/to/FDMED1.AIP]
//
// Default AIP path assumes the extract sits beside the fork:
//   ../iso-extract/INSTALL/DATA/DARK/AIP/FDMED1.AIP

var fs = require('fs');
var path = require('path');
var EconomyAI = require('../src/js/ai/economy.js');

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

var aip_path = process.argv[2] ||
	path.join(__dirname, '..', '..', 'iso-extract', 'INSTALL', 'DATA', 'DARK', 'AIP', 'FDMED1.AIP');

// ---- parse the real spec file -------------------------------------------
if (!fs.existsSync(aip_path))
{
	console.log('SKIP  real AIP not found at ' + aip_path + ' (pass a path to run those tests)');
}
else
{
	var parsed = EconomyAI.parseAIP(fs.readFileSync(aip_path, 'utf8'));
	var lost_data = parsed.errors.filter(function(e) { return /["']/.test(e.text); });
	check('FDMED1.AIP parses with no DATA lines lost', parsed.lines.length > 0 &&
		lost_data.length === 0, lost_data.length + ' data-looking lines rejected: ' +
		JSON.stringify(lost_data.slice(0, 3)));
	check('ratio tables parsed (parse-only, semantics next slice)',
		parsed.ratios.length > 0 && parsed.ratios.some(function(r)
		{ return r.item_name === 'FGSkyBike' && r.base_name === 'FGMediumTank' && r.ratio === 0.5; }),
		JSON.stringify(parsed.ratios.slice(0, 2)) + ' n=' + parsed.ratios.length);
	var names = parsed.accounts.map(function(a) { return a.name; });
	check('UCP accounts parsed: Slush_fund / Base_building / Offensive',
		names.indexOf('Slush_fund') !== -1 && names.indexOf('Base_building') !== -1 &&
		names.indexOf('Offensive') !== -1, JSON.stringify(parsed.accounts));
	check('account splits read correctly (Base 40%/4000, Offensive 60%/6000)',
		parsed.accounts.every(function(a)
		{
			if (a.name === 'Base_building') return a.budget === 40 && a.max_reserve === 4000;
			if (a.name === 'Offensive') return a.budget === 60 && a.max_reserve === 6000;
			return a.budget === -1; // Slush_fund = UNLIMITED
		}), JSON.stringify(parsed.accounts));
	check('parse found the opening tier lines', parsed.lines.some(function(l)
		{ return l.item_name === 'fh1'; }), 'no fh1 line in parse output');

	// FDMED1 opening (medium difficulty Freedom Guard): fh1 x1, crews x2,
	// then water collection. Fresh base -> top-priority deficits first.
	var empty = EconomyAI.plan(EconomyAI.makeUCP('opening', -1, -1, parsed.lines), {}, 0);
	var top = empty.intents.filter(function(i) { return i.priority === 19; });
	check('fresh base: priority-19 tier fires first', empty.intents.length > 0 &&
		empty.intents[0].priority === 19, JSON.stringify(empty.intents.slice(0, 2)));
	check('fresh base: wants 1 fh1', top.some(function(i)
		{ return i.item_name === 'fh1' && i.qty === 1; }), JSON.stringify(top));
	check('fresh base: wants 2 construction crews', top.some(function(i)
		{ return i.item_name === 'FGConstructionCrew' && i.qty === 2; }), JSON.stringify(top));

	// Satisfied counts drop out of the plan (NUMBER_TO_HAVE = deficit logic).
	// Feed every line at priority >= 17 its full build_amount — whatever the
	// real file contains at those tiers, nothing there may fire an intent.
	var fed = {};
	parsed.lines.forEach(function(l)
	{
		if (l.priority >= 17 && l.build_type === 'NUMBER_TO_HAVE')
		{
			fed[l.item_name] = l.build_amount;
		}
	});
	var fed_plan = EconomyAI.plan(EconomyAI.makeUCP('opening', -1, -1, parsed.lines), fed, 5);
	var fed_top = fed_plan.intents.filter(function(i) { return i.priority >= 17; });
	check('satisfied account lines produce no intents', fed_top.length === 0,
		JSON.stringify(fed_top));

	// Budget guard
	var ucp = EconomyAI.makeUCP('capped', 100, 100, parsed.lines);
	check('reserve blocks past budget', !EconomyAI.reserve(ucp, 90, 20) &&
		EconomyAI.reserve(ucp, 90, 10), 'reserve math wrong');
	check('UNLIMITED budget never blocks', EconomyAI.reserve(
		EconomyAI.makeUCP('free', -1, -1, parsed.lines), 9999, 1), 'unlimited failed');
}

// ---- synthetic spec-violation cases --------------------------------------
var BT = EconomyAI.BUILD_TYPE;
var lines_ok = [
	{ priority: 20, item_name: 'a', build_type: 'NUMBER_TO_HAVE', build_amount: 2 },
	{ priority: 10, item_name: 'b', build_type: 'RATIO_TO_HAVE', build_amount: 0.5 }
];
var bad_mixed = EconomyAI.plan(EconomyAI.makeUCP('m', -1, -1, [
	{ priority: 20, item_name: 'a', build_type: 'NUMBER_TO_HAVE', build_amount: 1 },
	{ priority: 20, item_name: 'b', build_type: 'NUMBER_TO_BUILD', build_amount: 3 }
]), {}, 0);
check('mixed types in one tier -> error, tier skipped', bad_mixed.errors.length === 1 &&
	bad_mixed.intents.length === 0, JSON.stringify(bad_mixed));

var bad_ratio = EconomyAI.plan(EconomyAI.makeUCP('r', -1, -1, [
	{ priority: 30, item_name: 'a', build_type: 'RATIO_TO_HAVE', build_amount: 1 },
	{ priority: 10, item_name: 'b', build_type: 'NUMBER_TO_HAVE', build_amount: 1 }
]), {}, 4);
check('RATIO outside lowest tier -> error, tier skipped', bad_ratio.errors.length === 1 &&
	bad_ratio.intents.length === 1 && bad_ratio.intents[0].item_name === 'b',
	JSON.stringify(bad_ratio));

var ratio_ok = EconomyAI.plan(EconomyAI.makeUCP('r2', -1, -1, lines_ok), { a: 2, b: 0 }, 10);
check('RATIO_TO_HAVE scales with total units (want 5, have 0 -> qty 5)',
	ratio_ok.intents.length === 1 && ratio_ok.intents[0].qty === 5 &&
	ratio_ok.intents[0].item_name === 'b', JSON.stringify(ratio_ok));

var broken = EconomyAI.parseAIP('garbage line here\n\n19, "x", NUMBER_TO_HAVE, 1;');
check('garbage lines are reported, good lines still parse', broken.lines.length === 1 &&
	broken.errors.length === 1, JSON.stringify(broken));

// ---- verdict --------------------------------------------------------------
console.log(failures === 0 ? '\nALL PASS' : '\n' + failures + ' FAILURE(S)');
process.exit(failures === 0 ? 0 : 1);
