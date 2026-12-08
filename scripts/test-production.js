#!/usr/bin/env node
// Suite #9 — Per-player ProducingQueue isolation (D24a).
// Proves:
//  - Human and AI can queue/produce the SAME unit proto simultaneously
//    without colliding on counts, progress, pause, building_id, or refunds.
//  - Human selecting a building NEVER blocks or hijacks AI production.
//  - AI production never plays human UI sounds.
//  - Cancelling human's queue leaves AI's queue intact (and refunds right payer).
//  - Low-power slows progress AND credit drain proportionally (no 2x cost bug).
//  - Destroyed factory transfers/cancels per-player cleanly.
//
//   node scripts/test-production.js

global.PLAYER_NEUTRAL = 0;
global.PLAYER_HUMAN = 1;
global.PLAYER_COMPUTER1 = 2;
global.BUILDING_STATE_NORMAL = 1;
global.BUILDING_STATE_PRODUCING = 2;
global.LOW_POWER_PRODUCTION_FACTOR = 0.5;

var ProducingQueue = require('../src/js/construct_queue.js');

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

function makePlayer(money, lowPower)
{
	return {
		_money: money,
		_low: !!lowPower,
		haveEnoughMoney: function(n) { return n <= this._money; },
		decMoney: function(n) { this._money -= parseInt(n); },
		addMoney: function(n) { this._money += parseInt(n); },
		energyLow: function() { return this._low; }
	};
}

function FakeBarracks() {}
function FakeHQ() {}

var GuardianProto = {
	obj_name: 'Guardian',
	resource_key: 'guardian',
	cost: 400,
	construction_time: 4,
	construction_building: [FakeBarracks],
	enabled: [false, true, true]
};

var sounds = [];
var produced = [];

function setup(opts)
{
	opts = opts || {};
	sounds = [];
	produced = [];
	ProducingQueue.reset();

	var humanBarracks = new FakeBarracks();
	humanBarracks.uid = 10;
	humanBarracks.player = PLAYER_HUMAN;
	humanBarracks.state = BUILDING_STATE_NORMAL;
	humanBarracks._proto = FakeBarracks;
	humanBarracks.produce = function(p) { produced.push({ player: this.player, proto: p.obj_name, uid: this.uid }); };

	var humanHQ = new FakeHQ();
	humanHQ.uid = 11;
	humanHQ.player = PLAYER_HUMAN;
	humanHQ.state = BUILDING_STATE_NORMAL;
	humanHQ._proto = FakeHQ;

	var aiBarracks = new FakeBarracks();
	aiBarracks.uid = 20;
	aiBarracks.player = PLAYER_COMPUTER1;
	aiBarracks.state = BUILDING_STATE_NORMAL;
	aiBarracks._proto = FakeBarracks;
	aiBarracks.produce = function(p) { produced.push({ player: this.player, proto: p.obj_name, uid: this.uid }); };

	global.InterfaceSoundQueue = {
		addIfEmpty: function(s) { sounds.push('q:' + s); },
		addSound: function(s) { sounds.push('q:' + s); }
	};
	global.AbstractBuilding = {
		canSelectedProduce: function(obj) {
			if (game.selected_info.is_building)
				return obj.construction_building.indexOf(game.objects[game.selected_objects[0]]._proto) != -1;
			return true;
		}
	};
	global.game = {
		debug: { quick_build: false },
		resources: { play: function(s) { sounds.push('r:' + s); } },
		players: [null, makePlayer(opts.humanMoney !== undefined ? opts.humanMoney : 5000, opts.humanLow),
			makePlayer(opts.aiMoney !== undefined ? opts.aiMoney : 5000, opts.aiLow)],
		objects: { 10: humanBarracks, 11: humanHQ, 20: aiBarracks },
		selected_objects: opts.selected || [],
		selected_info: { is_building: !!(opts.selected && opts.selected.length === 1) },
		findCompatibleInstance: function(arr, player) {
			for (var k in this.objects)
				for (var j = 0; j < arr.length; ++j)
					if ((this.objects[k] instanceof arr[j]) && this.objects[k].player === player)
						return this.objects[k];
			return null;
		}
	};
}

// 1. Human has HQ selected -> AI still queues Guardian into AI barracks without fail/hijack
setup({ selected: [11] });
var okAi = ProducingQueue.addProduction(GuardianProto, PLAYER_COMPUTER1);
check('AI queues Guardian even while human has HQ selected',
	okAi === true &&
	ProducingQueue.getCount(GuardianProto, PLAYER_COMPUTER1) === 1 &&
	ProducingQueue.getCount(GuardianProto, PLAYER_HUMAN) === 0 &&
	ProducingQueue.getState(GuardianProto, PLAYER_COMPUTER1).building_id === 20,
	JSON.stringify(ProducingQueue.getState(GuardianProto, PLAYER_COMPUTER1)));

check('AI queueing produces zero human UI sounds', sounds.length === 0, JSON.stringify(sounds));

// 2. Human AND AI simultaneously queue the SAME unit proto
var okHuman = ProducingQueue.addProduction(GuardianProto, PLAYER_HUMAN);
// human has HQ selected -> cannot produce Guardian from HQ (matches human rule)
check('human with HQ selected still respects canSelectedProduce', okHuman === false);

game.selected_objects = [];
game.selected_info.is_building = false;
okHuman = ProducingQueue.addProduction(GuardianProto, PLAYER_HUMAN);
ProducingQueue.addProduction(GuardianProto, PLAYER_HUMAN);
ProducingQueue.addProduction(GuardianProto, PLAYER_COMPUTER1);

check('independent per-player counts for same unit proto',
	okHuman === true &&
	ProducingQueue.getCount(GuardianProto, PLAYER_HUMAN) === 2 &&
	ProducingQueue.getCount(GuardianProto, PLAYER_COMPUTER1) === 2 &&
	ProducingQueue.getState(GuardianProto, PLAYER_HUMAN).building_id === 10 &&
	ProducingQueue.getState(GuardianProto, PLAYER_COMPUTER1).building_id === 20);

// 3. Advance ticks — both factories produce independently into their own player
for (var t = 0; t < 6; ++t) ProducingQueue.run();
check('both players spawn their own Guardian from their own factory',
	produced.length === 2 &&
	produced.some(function(p) { return p.player === PLAYER_HUMAN && p.uid === 10; }) &&
	produced.some(function(p) { return p.player === PLAYER_COMPUTER1 && p.uid === 20; }) &&
	ProducingQueue.getCount(GuardianProto, PLAYER_HUMAN) === 1 &&
	ProducingQueue.getCount(GuardianProto, PLAYER_COMPUTER1) === 1,
	JSON.stringify(produced));

// 4. Human cancels whole queue -> AI queue completely unaffected, human gets refund
ProducingQueue.run(); // step progress by 1 (100c spent)
ProducingQueue.run(); // wait: state is already PRODUCING, progress now 2
var humanBefore = game.players[PLAYER_HUMAN]._money;
var aiBefore = game.players[PLAYER_COMPUTER1]._money;
ProducingQueue.cancelQueue(GuardianProto, PLAYER_HUMAN);
check('human cancelQueue leaves AI queue & progress untouched',
	ProducingQueue.getCount(GuardianProto, PLAYER_HUMAN) === 0 &&
	ProducingQueue.getCount(GuardianProto, PLAYER_COMPUTER1) === 1 &&
	ProducingQueue.getProgress(GuardianProto, PLAYER_COMPUTER1) > 0 &&
	game.players[PLAYER_HUMAN]._money > humanBefore &&
	game.players[PLAYER_COMPUTER1]._money === aiBefore);

// 5. Low power slows progress AND credit drain proportionally (no 2x overcharge)
setup({ aiMoney: 1000, aiLow: true });
ProducingQueue.addProduction(GuardianProto, PLAYER_COMPUTER1);
ProducingQueue.run(); // transitions NORMAL -> PRODUCING
ProducingQueue.run(); // 1 low-power step: +0.5 progress, -50 credits
check('low power scales both progress and cost by 0.5x',
	ProducingQueue.getProgress(GuardianProto, PLAYER_COMPUTER1) === 0.5 &&
	game.players[PLAYER_COMPUTER1]._money === 950,
	'prog=' + ProducingQueue.getProgress(GuardianProto, PLAYER_COMPUTER1) +
	' money=' + game.players[PLAYER_COMPUTER1]._money);

// 6. Destroyed AI factory cancels AI queue cleanly without disturbing human queue
setup();
ProducingQueue.addProduction(GuardianProto, PLAYER_HUMAN);
ProducingQueue.addProduction(GuardianProto, PLAYER_COMPUTER1);
delete game.objects[20];
ProducingQueue.run();
check('destroyed AI factory clears AI queue while human still runs',
	ProducingQueue.getCount(GuardianProto, PLAYER_COMPUTER1) === 0 &&
	ProducingQueue.getCount(GuardianProto, PLAYER_HUMAN) === 1 &&
	game.objects[10].state === BUILDING_STATE_PRODUCING);

// 7. Reset clears everything on level restart
ProducingQueue.reset();
check('reset() zeroes all per-player counts and queues',
	ProducingQueue.getCount(GuardianProto, PLAYER_HUMAN) === 0 &&
	ProducingQueue.getCount(GuardianProto, PLAYER_COMPUTER1) === 0 &&
	ProducingQueue._getTotalProducingCount() === 0);

console.log(failures ? '\n' + failures + ' FAILURE(S)' : '\nALL PASS');
process.exit(failures ? 1 : 0);
