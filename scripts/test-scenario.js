#!/usr/bin/env node
// Test harness for Scenario end conditions (js/scenario.js).
// Pure decision core — provable with node alone (D9 doctrine).
//
//   node scripts/test-scenario.js

// scenario.js reads the player constants as browser globals at load time.
global.PLAYERS_COUNT = 3;
global.PLAYER_NEUTRAL = 0;
global.PLAYER_HUMAN = 1;
global.PLAYER_COMPUTER1 = 2;

var Scenario = require('../src/js/scenario.js');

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

// Object stubs: scenario.js only instanceof-checks and reads .player.
function B(player) { this.player = player; }
global.AbstractBuilding = B;
global.AbstractUnit = B;
var mk = function(list) { return list.map(function(p) { return new B(p); }); };

/* ---- legacy fast-path: byte-for-byte the old 2013 rule ---- */
Scenario.reset();
check('legacy: both alive -> null', Scenario.checkGameOver(mk([1, 2, 1])) === null);
check('legacy: human wiped -> lose', Scenario.checkGameOver(mk([2, 0])) === 'lose');
check('legacy: computer wiped -> win', Scenario.checkGameOver(mk([1, 0, 1])) === 'win');
check('legacy: everyone dead -> lose (human checked first, as before)',
	Scenario.checkGameOver(mk([0])) === 'lose');

check('legacy rel(): human<->computer1 enemy',
	Scenario.rel(PLAYER_HUMAN, PLAYER_COMPUTER1) === 0 && Scenario.rel(PLAYER_COMPUTER1, PLAYER_HUMAN) === 0);
check('legacy rel(): neutral player is neutral',
	Scenario.rel(PLAYER_HUMAN, PLAYER_NEUTRAL) === 1);

/* ---- alliance mode: M01F's first three teams, straight from scn-parse ----
 * team0 (Freedom Guard, human): [2 0 1]  — enemy team1, neutral team2
 * team1 (Imperium):            [0 2 1]
 * team2 (civilian):            [1 1 2]
 * Kill-all NON-ALLIES: the neutral team2 must fall too before team0 wins.
 */
var M01F3 = [
	[2, 0, 1],
	[0, 2, 1],
	[1, 1, 2],
];
Scenario.setup(M01F3, 0);
check('matrix: all alive -> null', Scenario.checkGameOver(mk([0, 1, 2])) === null);
check('matrix: enemy dead but neutral alive -> null (kill-all NON-ALLIES)',
	Scenario.checkGameOver(mk([2, 0, 0])) === null);
check('matrix: enemy + neutral dead -> win', Scenario.checkGameOver(mk([0, 0])) === 'win');
check('matrix: human wiped -> lose', Scenario.checkGameOver(mk([1, 2])) === 'lose');
check('matrix: human + enemy dead, civilian alive -> lose (civilian satisfied ITS kill-all)',
	Scenario.checkGameOver(mk([2])) === 'lose');

/* ---- allies: me and team1 allied against team2 ---- */
var WITH_ALLY = [
	[2, 2, 0],
	[2, 2, 0],
	[0, 0, 2],
];
Scenario.setup(WITH_ALLY, 0);
check('ally: human down but ally alive -> null (donations can revive; manual)',
	Scenario.checkGameOver(mk([1, 2])) === null);
check('ally: whole side down -> lose', Scenario.checkGameOver(mk([2])) === 'lose');
check('ally: enemy dead -> win', Scenario.checkGameOver(mk([0, 1])) === 'win');
check('ally: mutual annihilation -> lose (enemy win checked first)',
	Scenario.checkGameOver(mk([])) === 'lose');

/* ---- setup/reset roundtrip ---- */
Scenario.reset();
check('reset: back to legacy', Scenario.alliance === null &&
	Scenario.checkGameOver(mk([1, 2])) === null);

/* ---- merged alliance view (CK guide, Players Menu) ----
 * "Only one side has to be an enemy for both to become enemies, but
 * both sides have to be set to allies for them to ally." */
Scenario.setup([
	[2, 0, 2],   // 0 calls 1 ENEMY but 2 ALLY
	[2, 2, 1],   // 1 calls 0 ALLY (one-sided!), 2 neutral
	[2, 1, 2],
], 0);
check('merged: one-sided enemy -> ENEMY (0<->1)',
	Scenario.relMerged(0, 1) === 0 && Scenario.relMerged(1, 0) === 0);
check('merged: ally + neutral -> NEUTRAL (0<->1 needs both)',
	Scenario.relMerged(0, 2) === 2 && Scenario.relMerged(1, 2) === 1);
Scenario.reset();

console.log(failures ? '\n' + failures + ' FAILURE(S)' : '\nALL PASS');
process.exit(failures ? 1 : 0);
