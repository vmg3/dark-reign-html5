// StrategyAI v1 — the AI player loop (roadmap #2, second half: "wire plan()
// into an actual AI player loop"). DECISIONS.md D10.
//
// Lane boss: opencode-zai, 2026-11-29 (household law: one sidequest each,
// and Dark Reign is this lane).
//
// Architecture (D9 doctrine: pure core, thin engine adapter, node-testable):
//
//   decide(state) — PURE. Given {counts, money, combat, total_units,
//     threat_pos, prices} it returns ordered actions. Never touches game
//     state. Tested by scripts/test-strategy.js.
//
//   tick() — adapter. Called every game run; self-gates to one real
//     decision per STRATEGY_TICK_RUNS runs. Scans game.objects once, builds
//     the state, executes actions: production via ProducingQueue (now
//     per-player), unit orders via orderAttack/orderMove.
//
// Posture state machine (v1):
//   build_up — workers at quota, army grows per the default UCP.
//   attack   — army reached ATTACK_ARMY_SIZE: idle combat units attack the
//              nearest enemy object to our base. Back to build_up when the
//              army is spent (< 1 combat unit).
//   defend   — enemy inside the base perimeter wins over everything else
//              for one tick (the army recalls; DefenseAI/TacticalAI keep
//              doing the local shooting response as before).
//
// Known limitation (inherited from the 2013 "//@todo Separate functionality
// by players"): producing_count / producing_progress live on the shared
// proto, so both players queueing the SAME proto would share counters.
// Harmless while the human and AI build lists don't overlap (fg1/test1);
// proper per-player proto state is v2 work.

var StrategyAI = {

	// one strategy decision every 100 runs = 2 s of game time (50 runs/s)
	TICK_RUNS: 100,

	// cells around our base anchor that count as "our perimeter"
	DEFEND_RADIUS: 12,

	// idle combat units needed before the AI stops building and attacks
	ATTACK_ARMY_SIZE: 4,

	// opening stipend. fg1/test1-era levels give COMPUTER1 buildings but no
	// income launch pad, so without seed money the loop never produces.
	// v2 (real water economy: harvester + pad owned by AI): set to 0.
	START_MONEY: 15000,

	// eco units — everything else that can move is treated as combat units
	WORKER_NAMES: ['Construction Rig', 'Freighter', 'Hover Freighter'],

	// fallback build list when the level gives our player none
	// (fg1/test1 return [] for PLAYER_COMPUTER1). Resolved lazily via
	// window[] so node tests never need the game classes.
	DEFAULT_BUILDABLE_NAMES: [
		'ConstructionRigUnit', 'FreighterUnit',
		'RaiderUnit', 'SpiderBikeUnit', 'GuardianUnit', 'ExterminatorUnit'
	],

	// unit proto constructors are loaded per level; keep null until init()
	buildables: [],
	ucp: null,
	player_type: null,
	_run: 0,
	posture: 'build_up',

	// ---- pure core --------------------------------------------------------

	// state = {
	//   counts: { obj_name: owned+queued }, money: int,
	//   combat: int, total_units: int,
	//   threat_pos: {x,y} | null, prices: { obj_name: cost }
	// }
	// returns { actions: [...], errors: [...] } — actions in priority order:
	//   {type:'defend', pos} | {type:'attack'} | {type:'build', item, qty}
	decide: function(state)
	{
		state = state || {};
		var counts = state.counts || {};
		var money = state.money || 0;
		var out = { actions: [], errors: [] };

		// 1. defense first — an enemy at the gate outranks every plan
		if (state.threat_pos)
		{
			out.actions.push({ type: 'defend', pos: state.threat_pos });
			return out;
		}

		// 2. offense — army big enough: stop building, start the wave
		if ((state.combat || 0) >= this.ATTACK_ARMY_SIZE)
		{
			out.actions.push({ type: 'attack' });
			return out;
		}

		// 3. economy — first affordable deficit from the UCP plan
		if (!this.ucp)
		{
			return out;
		}
		var plan = EconomyAI.plan(this.ucp, counts, state.total_units || 0);
		out.errors = plan.errors;

		for (var i = 0; i < plan.intents.length; ++i)
		{
			var intent = plan.intents[i];
			var price = state.prices ? state.prices[intent.item_name] : undefined;

			// unknown price = can't evaluate = skip (an item outside our
			// buildable list must never be queued blind)
			if (price === undefined || price > money)
			{
				continue; // unpriced or unaffordable — try the next, cheaper tier
			}

			out.actions.push({ type: 'build', item: intent.item_name, qty: 1, intent: intent });
			break; // one production decision per tick (queue caps handle the rest)
		}

		return out;
	},

	// ---- engine adapter ---------------------------------------------------

	init: function(player_type)
	{
		if (!game.players[player_type])
		{
			return;
		}

		this.player_type = player_type;
		this._run = 0;
		this.posture = 'build_up';

		// buildables: the level's list for our player, else the default army
		var lists = CurrentLevel.getAvailableUnits();
		this.buildables = (lists && lists[player_type] && lists[player_type].length)
			? lists[player_type].slice(0)
			: this._resolveDefaultBuildables();

		// 2026-12-08 (z, knobs task): AIKnobs.apply() before init() sets
		// the preset's constants AND ucp — keep the preset's build program
		// instead of stamping the default over it.
		if (!(typeof AIKnobs !== 'undefined' && AIKnobs.current))
			this.ucp = this._makeDefaultUCP();

		// seed money (see START_MONEY note above)
		game.players[player_type].addMoney(this.START_MONEY);
	},

	tick: function()
	{
		if (!this.player_type || !game.started || game.paused)
		{
			return;
		}
		this._run++;
		if ((this._run % this.TICK_RUNS) !== 0)
		{
			return;
		}

		// prereq-driven enable flags are per-player already — refresh ours
		if (typeof InterfaceConstructManager !== 'undefined')
		{
			InterfaceConstructManager._checkArrayAvailability(this.buildables, this.player_type);
			InterfaceConstructManager._checkUpgrade(this.player_type);  // v1.1: keep can_upgrade_now fresh for the AI
		}

		var state = this._scan();
		var decision = this.decide(state);

		for (var i = 0; i < decision.actions.length; ++i)
		{
			var action = decision.actions[i];

			if (action.type === 'build')
			{
				this._executeBuild(action.item, state.money);
			}
			else if (action.type === 'defend')
			{
				this._executeDefend(action.pos, state.combat);
			}
			else if (action.type === 'attack')
			{
				this._executeAttack(state.base_pos, state.combat);
			}
		}

		// keep the factory block clear so births never hit the wall-born
		// fallback (D12b)
		this._sweepYard();
	},

	_scan: function()
	{
		var px = this.player_type;
		var counts = {};
		var prices = {};
		var total_units = 0;
		var combat = 0;
		var base_pos = null;
		var threat_pos = null;
		var i, obj, name;

		for (i in game.objects)
		{
			obj = game.objects[i];
			if (!obj || obj.player !== px)
			{
				continue;
			}

			name = obj._proto.obj_name;
			counts[name] = (counts[name] || 0) + 1;

			if (!obj.is_building)
			{
				total_units++;
				if (!this._isWorker(name))
				{
					combat++;
				}
			}
			else if (!base_pos && obj.getCell)
			{
				var cell = obj.getCell();
				base_pos = { x: cell.x, y: cell.y };
			}
		}

		// units still in the production queue count toward quotas, or the AI
		// would re-queue the same deficit every tick until they are born
		var buildable = {};
		for (i = 0; i < this.buildables.length; ++i)
		{
			obj = this.buildables[i];
			prices[obj.obj_name] = obj.cost;
			buildable[obj.obj_name] = !!obj.enabled[px];  // v1.1: same source the build menu shades from
			var qcount = (typeof ProducingQueue !== 'undefined' && ProducingQueue.getCount)
				? ProducingQueue.getCount(obj, px)
				: (obj.producing_count || 0);
			if (qcount > 0)
			{
				counts[obj.obj_name] = (counts[obj.obj_name] || 0) + qcount;
			}
		}

		if (base_pos)
		{
			threat_pos = this._findThreat(base_pos);
		}

		return {
			counts: counts,
			money: game.players[px]._money,
			combat: combat,
			total_units: total_units,
			base_pos: base_pos,
			threat_pos: threat_pos,
			prices: prices,
			buildable: buildable
		};
	},

	_executeBuild: function(item_name, money)
	{
		var proto = this._protoByName(item_name);
		if (!proto || !proto.enabled[this.player_type])
		{
			this._tryUpgradeFor(proto); // v1.1: spend on unlocking instead of waiting forever
			return;
		}

		var player = game.players[this.player_type];
		if (!player.haveEnoughMoney(proto.cost))
		{
			return;
		}

		// budget accounting through the economy planner (D9 API)
		if (!EconomyAI.reserve(this.ucp, 0, proto.cost))
		{
			return;
		}

		ProducingQueue.addProduction(proto, this.player_type);
	},

	// v1.1: the UCP wants an upgrade-gated unit -> spend on the building
	// upgrade that unlocks it. One link per strategy tick; when a link is
	// itself gated, recurse into its prereqs (freighter -> Assembly2 needs
	// HQ2 first: tick 1 upgrades HQ->HQ2, tick 2 Assembly->Assembly2, tick
	// 3 the freighter itself unshades and queues). Money goes through the
	// planner budget so the army tiers feel the purchase.
	_tryUpgradeFor: function(proto, depth)
	{
		if (!proto || !proto.require_building || !this.ucp || (depth || 0) > 3)
		{
			return false;
		}
		depth = (depth || 0) + 1;

		var missing = [], i, k, b;
		for (i = 0; i < proto.require_building.length; ++i)
		{
			if (proto.require_building[i].count[this.player_type] == 0)
			{
				missing.push(proto.require_building[i]);
			}
		}

		for (i = 0; i < missing.length; ++i)
		{
			for (k in game.objects)
			{
				b = game.objects[k];
				if (!b || !b.is_building || b.player !== this.player_type ||
					!b._proto || b._proto.upgrade_to !== missing[i])
				{
					continue;
				}

				InterfaceConstructManager._checkUpgrade(this.player_type);
				if (!b.isUpgradePossible())
				{
					// this link is itself gated — chase its prereqs first
					if (this._tryUpgradeFor(missing[i], depth))
					{
						return true;
					}
					continue;
				}
				if (!EconomyAI.reserve(this.ucp, 0, b._proto.upgrade_to.cost))
				{
					return false; // saving up for it — spend nothing else this tick
				}
				game.upgradeBuilding(b);
				return true; // one build/upgrade action per tick
			}
		}

		return false;
	},

	_executeDefend: function(pos)
	{
		var target = this._nearestEnemyTo(pos, false);
		if (!target)
		{
			return; // threat died to the turrets already
		}

		var units = this._idleCombatUnits();
		for (var i = 0; i < units.length; ++i)
		{
			units[i].orderAttack(target, false);
		}
	},

	// v1.2 (Parker report: units parked on the lab doors can seal the next
	// birth inside the footprint — produce()'s ring search finds no free
	// cell and the fallback drops the newborn on BUILDING tiles, where no
	// path can ever start): idle red units standing in the factory block
	// are shooed to the staging strip north of the compound every strategy
	// tick. Workers included — rigs idle at a door block exactly like
	// bikers. Doubles as a rally point: newborns march out of the yard on
	// their first tick instead of loitering at the exits.
	YARD_RECT: { x1: 57, y1: 105, x2: 75, y2: 119 },
	STAGING_CELL: { x: 64, y: 103 },

	_sweepYard: function()
	{
		var rect = this.YARD_RECT, staging = this.STAGING_CELL, k, u, cell;
		for (k in game.objects)
		{
			u = game.objects[k];
			if (!u || u.is_building || u.player !== this.player_type ||
				u.state !== UNIT_STATE_STAND)
			{
				continue;
			}
			cell = u.getCell();
			if (cell.x >= rect.x1 && cell.x <= rect.x2 &&
				cell.y >= rect.y1 && cell.y <= rect.y2)
			{
				u.orderMove(staging.x, staging.y, false);
			}
		}
	},

	_executeAttack: function(base_pos)
	{
		if (this.posture === 'attack' && this._idleCombatUnits().length === 0)
		{
			// wave is out and fighting; nothing idle to send this tick
			return;
		}

		var target = this._nearestEnemyTo(base_pos, true);
		if (!target)
		{
			return;
		}

		this.posture = 'attack';
		var units = this._idleCombatUnits();
		for (var i = 0; i < units.length; ++i)
		{
			units[i].orderAttack(target, false);
		}
	},

	// ---- helpers ----------------------------------------------------------

	_isWorker: function(obj_name)
	{
		return this.WORKER_NAMES.indexOf(obj_name) !== -1;
	},

	_idleCombatUnits: function()
	{
		var out = [];
		for (var i in game.objects)
		{
			var obj = game.objects[i];
			if (obj && !obj.is_building && obj.player === this.player_type &&
				obj.state === UNIT_STATE_STAND && !this._isWorker(obj._proto.obj_name))
			{
				out.push(obj);
			}
		}
		return out;
	},

	// nearest enemy object to pos; prefer_buildings skips units (waves march
	// on the base, defence shoots whatever is closest)
	_nearestEnemyTo: function(pos, prefer_buildings)
	{
		var best = null;
		var best_d = Infinity;
		for (var i in game.objects)
		{
			var obj = game.objects[i];
			if (!obj || !game.players[this.player_type].isEnemy(obj.player))
			{
				continue;
			}
			if (prefer_buildings && !obj.is_building)
			{
				continue;
			}

			if (!obj.getCell)
			{
				continue;
			}
			var cell = obj.getCell();
			var dx = cell.x - pos.x;
			var dy = cell.y - pos.y;
			var d = dx * dx + dy * dy;
			if (d < best_d)
			{
				best_d = d;
				best = obj;
			}
		}

		// no buildings left? fall back to any enemy object
		if (!best && prefer_buildings)
		{
			return this._nearestEnemyTo(pos, false);
		}
		return best;
	},

	_findThreat: function(base_pos)
	{
		var r2 = this.DEFEND_RADIUS * this.DEFEND_RADIUS;
		for (var i in game.objects)
		{
			var obj = game.objects[i];
			if (!obj || !obj.getCell || obj.is_building || !game.players[this.player_type].isEnemy(obj.player))
			{
				continue;
			}
			var cell = obj.getCell();
			var dx = cell.x - base_pos.x;
			var dy = cell.y - base_pos.y;
			if (dx * dx + dy * dy <= r2)
			{
				return { x: cell.x, y: cell.y };
			}
		}
		return null;
	},

	_protoByName: function(item_name)
	{
		for (var i = 0; i < this.buildables.length; ++i)
		{
			if (this.buildables[i].obj_name === item_name)
			{
				return this.buildables[i];
			}
		}
		return null;
	},

	_resolveDefaultBuildables: function()
	{
		var out = [];
		for (var i = 0; i < this.DEFAULT_BUILDABLE_NAMES.length; ++i)
		{
			var cls = window[this.DEFAULT_BUILDABLE_NAMES[i]];
			if (cls)
			{
				out.push(cls);
			}
		}
		return out;
	},

	// default UCP: workers first, then a mixed army per the AIP spec rules
	// (RATIO_* items only in the lowest priority tier — D9)
	_makeDefaultUCP: function()
	{
		var lines = [
			'30, "Construction Rig", NUMBER_TO_HAVE, 1;',
			'20, "Freighter", NUMBER_TO_HAVE, 2;',
			'10, "Spider Bike", NUMBER_TO_HAVE, 2;',
			'10, "Raider", NUMBER_TO_HAVE, 2;',
			'5, "Guardian", RATIO_TO_HAVE, 3;',
			'5, "Exterminator", RATIO_TO_HAVE, 2;'
		];
		var parsed = EconomyAI.parseAIP(lines.join('\n'));
		return EconomyAI.makeUCP('STRATEGY_DEFAULT', -1, -1, parsed.lines);
	}
};

// node harness support (game loads this as a plain global; no modules in 2013)
if (typeof module !== 'undefined' && module.exports)
{
	module.exports = StrategyAI;
}
