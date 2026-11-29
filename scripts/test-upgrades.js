#!/usr/bin/env node
// Test harness for StrategyAI's upgrade brain (_tryUpgradeFor, D12).
// Pure logic: stubs for game / InterfaceConstructManager / EconomyAI;
// proves the chain-walk + recursion without a browser (D9 doctrine:
// decision cores must be provable with node alone).
//
//   node scripts/test-upgrades.js

var StrategyAI = require('../src/js/ai/strategy.js');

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

var PLAYER = 2;  // PLAYER_COMPUTER1 slot in per-player arrays

function makeProto(owned)
{
	var count = [0, 0, 0, 0];
	count[PLAYER] = owned;
	return { count: count };
}

// the dependency chain, mirroring dependencies.js:
// freighter -> Assembly2 -> HQ2 -> (Assembly + Training, both owned)
var hq2 = makeProto(0);
hq2.require_building = [makeProto(1), makeProto(1)];
var assembly2 = makeProto(0);
assembly2.require_building = [hq2];
var freighter = { require_building: [assembly2] };

function makeBuilding(upgrade_to, possible)
{
	return {
		is_building: true,
		player: PLAYER,
		_proto: { upgrade_to: upgrade_to },
		isUpgradePossible: function () { return possible; }
	};
}

var upgraded = [];
global.InterfaceConstructManager = { _checkUpgrade: function () {} };

function setup(reserveOk, buildings)
{
	upgraded.length = 0;
	global.EconomyAI = { reserve: function () { return reserveOk; } };
	global.game = {
		objects: buildings,
		upgradeBuilding: function (b) { upgraded.push(b); return true; }
	};
	StrategyAI.player_type = PLAYER;
	StrategyAI.ucp = { name: 'stub' };
}

// A: direct link — the assembly itself is upgradable -> upgrade it
setup(true, { 1: makeBuilding(assembly2, true) });
check('A direct link upgrades the producer',
	StrategyAI._tryUpgradeFor(freighter) === true && upgraded.length === 1);

// B: gated link — assembly blocked (needs HQ2), HQ upgradable -> recursion
// lands on the ROOT of the chain, one upgrade this tick
setup(true, {
	1: makeBuilding(assembly2, false),
	2: makeBuilding(hq2, true)
});
check('B gated link recurses to the chain root (HQ first)',
	StrategyAI._tryUpgradeFor(freighter) === true &&
	upgraded.length === 1 && upgraded[0]._proto.upgrade_to === hq2);

// C: budget says save — nothing is spent
setup(false, { 1: makeBuilding(assembly2, true) });
check('C reserve decline = save up, no upgrade',
	StrategyAI._tryUpgradeFor(freighter) === false && upgraded.length === 0);

// D: nothing owned can morph into the missing prereq — quiet false
setup(true, {});
check('D no upgrade path = quiet false',
	StrategyAI._tryUpgradeFor(freighter) === false && upgraded.length === 0);

// E: chain blocked mid-way (assembly gated, no HQ to promote)
setup(true, { 1: makeBuilding(assembly2, false) });
check('E blocked chain = quiet false, no spend',
	StrategyAI._tryUpgradeFor(freighter) === false && upgraded.length === 0);

process.exit(failures ? 1 : 0);
