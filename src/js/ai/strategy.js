// StrategyAI v2 — the fighting AI player loop (D10 -> D24b).
//
// Architecture (D9 doctrine: pure core, thin engine adapter, node-testable):
//
//   decide(state) — PURE. Given {counts, money, combat, idle_combat,
//     total_units, threat_pos, prices, buildings, building_in_progress,
//     energy_low, energy_potential, energy_current, has_idle_rig,
//     building_prices, buildable_buildings, buildable, upgradable,
//     has_free_well} it returns ordered actions:
//       {type:'defend', pos} | {type:'attack'} |
//       {type:'construct', item} | {type:'build', item, qty}
//     Never touches game state. Tested by scripts/test-strategy.js.
//
//   chooseBuilding(state) — PURE. Rig-driven infrastructure planner:
//     HQ -> Power (D23) -> Water Launch Pad -> Training -> Assembly ->
//     2nd Water Pad -> Perimeter Turrets.
//
//   tick() — adapter. Called every game run; self-gates to one real
//     decision per TICK_RUNS runs. Manages harvesters, repairs damaged
//     buildings, continues forward assaults, plans & executes rig builds,
//     unit production (per-player ProducingQueue, D24a), upgrades (D12),
//     defense recalls, attack waves, and dynamic factory-exit sweeps.

var StrategyAI = {

	// one strategy decision every 100 runs = 2 s of game time (50 runs/s)
	TICK_RUNS: 100,

	// cells around our base anchor that count as "our perimeter"
	DEFEND_RADIUS: 12,

	// idle combat units needed before launching an attack wave
	ATTACK_ARMY_SIZE: 4,

	// 2026-12-10 (z, Parker M01F report): runs to hold the FIRST offense
	// wave. Campaign maps hand the AI a starting garrison, which already
	// satisfies ATTACK_ARMY_SIZE at boot — without a grace the wave
	// marches out while the human is still building their first rig.
	// Presets override via AIKnobs (0 = legacy instant pressure).
	// Live play only (decide() gates on state.runs); legacy callers unaffected.
	ATTACK_GRACE_RUNS: 0,

	// opening stipend so levels without a starting pad can still build one.
	// Once a Water Launch Pad + Freighters are active, real water sales fund
	// ongoing war indefinitely.
	START_MONEY: 15000,

	// base-building personality targets (overridden by AIKnobs presets)
	TARGET_TURRETS: 4,
	MAX_LAUNCH_PADS: 1,

	// eco units — everything else that can move is treated as combat units
	WORKER_NAMES: ['Construction Rig', 'Freighter', 'Hover Freighter'],

	// fallback unit build list when the level gives our player none
	DEFAULT_BUILDABLE_NAMES: [
		'ConstructionRigUnit', 'FreighterUnit', 'HoverFreighterUnit',
		'RaiderUnit', 'SpiderBikeUnit', 'GuardianUnit', 'ExterminatorUnit'
	],

	// fallback building list for rig-driven construction when the level omits
	// computer buildings (e.g. test1 = [], fg1 accidentally lists units)
	DEFAULT_BUILDING_NAMES: [
		'IMHeadquarterBuilding', 'TaelonPowerBuilding', 'WaterLaunchPadBuilding',
		'TrainingFacilityBuilding', 'AssemblyPlantBuilding', 'PlasmaTurretBuilding',
		'RepairStationBuilding', 'FieldHospitalBuilding'
	],

	// unit & building proto constructors are loaded per level
	buildables: [],
	buildable_buildings: [],
	ucp: null,
	player_type: null,
	presetName: null,
	_run: 0,
	posture: 'build_up',

	// ---- pure core --------------------------------------------------------

	// Pure building planner: decides what a free Construction Rig should build.
	// Returns { build, critical, cost } | { savingFor, critical, cost } | null.
	chooseBuilding: function(state)
	{
		if (!state || !state.has_idle_rig || !state.buildings)
		{
			return null;
		}

		var b = state.buildings;
		var prog = state.building_in_progress || {};
		var prices = state.building_prices || {};
		var can = state.buildable_buildings || {};
		var money = state.money || 0;

		function countOf(names)
		{
			var n = 0;
			for (var i = 0; i < names.length; ++i)
			{
				n += (b[names[i]] || 0);
			}
			return n;
		}
		function inProg(names)
		{
			for (var i = 0; i < names.length; ++i)
			{
				if (prog[names[i]]) return true;
			}
			return false;
		}
		function tryPick(name, critical, minReserve)
		{
			if (!can[name] || prices[name] === undefined) return null;
			var need = prices[name] + (minReserve || 0);
			if (money >= need)
			{
				return { build: name, critical: !!critical, cost: prices[name] };
			}
			if (critical)
			{
				return { savingFor: name, critical: true, cost: prices[name] };
			}
			return null;
		}

		var hqNames = ['Headquarter 1', 'Headquarter 2', 'Headquarter 3'];
		var pwrNames = ['Taelon Power Generator'];
		var padNames = ['Water Launch Pad'];
		var trnNames = ['Training Facility', 'Advanced Training Facility'];
		var asmNames = ['Assembly Plant', 'Advenced Assembly Plant'];
		var turNames = ['Plasma Turret', 'Laser Turret'];

		var hasHQ = countOf(hqNames) > 0 || inProg(hqNames);
		var pwrCnt = countOf(pwrNames);
		var padCnt = countOf(padNames);
		var hasTrn = countOf(trnNames) > 0 || inProg(trnNames);
		var hasAsm = countOf(asmNames) > 0 || inProg(asmNames);
		var turCnt = countOf(turNames);

		var pick;

		// 1. Headquarters — prerequisite for rigs & factories
		if (!hasHQ)
		{
			pick = tryPick('Headquarter 1', true, 0);
			if (pick) return pick;
		}

		// 2. Power — fix D23 under-power slowdowns (don't double-build while an
		// existing generator still has room to charge above current demand)
		var needPower = (pwrCnt === 0) ||
			(!!state.energy_low && (state.energy_potential === undefined ||
				state.energy_potential < (state.energy_current || 1)));
		if (needPower && !inProg(pwrNames))
		{
			pick = tryPick('Taelon Power Generator', true, 0);
			if (pick) return pick;
		}

		// 3. Water Launch Pad — real water economy (+ free Freighter)
		if (padCnt === 0 && !inProg(padNames))
		{
			pick = tryPick('Water Launch Pad', true, 0);
			if (pick) return pick;
		}

		// 4. Training Facility — infantry production
		if (!hasTrn)
		{
			pick = tryPick('Training Facility', !hasAsm, 0);
			if (pick) return pick;
		}

		// 5. Assembly Plant — vehicles & extra freighters
		if (!hasAsm)
		{
			pick = tryPick('Assembly Plant', false, 0);
			if (pick) return pick;
		}

		// 6. Economic expansion — 2nd Water Launch Pad when rich & free well exists
		var maxPads = this.MAX_LAUNCH_PADS || 1;
		if (padCnt < maxPads && !inProg(padNames) && state.has_free_well)
		{
			pick = tryPick('Water Launch Pad', false, 1500);
			if (pick) return pick;
		}

		// 7. Perimeter defense turrets up to preset target
		var targetTurrets = (this.TARGET_TURRETS !== undefined) ? this.TARGET_TURRETS : 4;
		if (turCnt < targetTurrets && !inProg(turNames))
		{
			pick = tryPick('Plasma Turret', false, 1000);
			if (pick) return pick;
		}

		return null;
	},

	// state = {
	//   counts: { obj_name: owned+queued }, money: int,
	//   combat: int, idle_combat?: int, total_units: int,
	//   threat_pos: {x,y} | null, prices: { obj_name: cost },
	//   buildable?: { obj_name: bool }, upgradable?: { obj_name: bool },
	//   buildings?: { obj_name: count }, ...
	// }
	// returns { actions: [...], errors: [...] }
	decide: function(state)
	{
		state = state || {};
		var counts = state.counts || {};
		var money = state.money || 0;
		var out = { actions: [], errors: [] };
		var liveMode = (state.idle_combat !== undefined);

		// 1. defense first — an enemy at the gate outranks every attack plan.
		// In legacy callers (no idle_combat), preserve exclusive single-action return.
		// In live play, dispatch defenders AND keep base production running.
		if (state.threat_pos)
		{
			out.actions.push({ type: 'defend', pos: state.threat_pos });
			if (!liveMode)
			{
				return out;
			}
		}

		// 2. offense — enough IDLE combat units ready: launch a wave!
		// In live play, launching Wave 1 does NOT freeze Wave 2 production.
		// ATTACK_GRACE_RUNS (live only, via state.runs) delays the FIRST
		// wave so garrison-only maps don't attack at boot (Parker 12-10).
		if (!state.threat_pos)
		{
			var ready = liveMode ? state.idle_combat : (state.combat || 0);
			var graced = !liveMode || state.runs === undefined ||
				state.runs >= (this.ATTACK_GRACE_RUNS || 0);
			if (ready >= this.ATTACK_ARMY_SIZE && graced)
			{
				out.actions.push({ type: 'attack' });
				if (!liveMode)
				{
					return out;
				}
			}
		}

		// 3. base construction (Rig -> HQ / Power / Water Pad / Factories / Turrets)
		var bplan = this.chooseBuilding(state);
		if (bplan && bplan.build)
		{
			out.actions.push({ type: 'construct', item: bplan.build });
			money = Math.max(0, money - (bplan.cost || 0));
		}

		// 4. economy & unit production — first affordable deficit from the UCP plan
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

			// unknown price = can't evaluate = skip
			if (price === undefined || price > money)
			{
				continue;
			}

			// if saving for a critical building (HQ/Power/Pad), only allow
			// workers (Rig/Freighter) through so we don't starve infrastructure
			if (bplan && bplan.savingFor && !this._isWorker(intent.item_name))
			{
				continue;
			}

			// skip units that are locked AND have no upgrade path yet (e.g. fg1
			// before Assembly Plant is built) so unlocked tiers still produce
			if (state.buildable && !state.buildable[intent.item_name] &&
				!(state.upgradable && state.upgradable[intent.item_name]))
			{
				continue;
			}

			out.actions.push({ type: 'build', item: intent.item_name, qty: 1, intent: intent });
			break; // one unit-production decision per tick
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

		// unit buildables: the level's list for our player, else default army
		var ulists = CurrentLevel.getAvailableUnits();
		this.buildables = (ulists && ulists[player_type] && ulists[player_type].length)
			? ulists[player_type].slice(0)
			: this._resolveDefaultBuildables(ulists);

		// building buildables: filter level list to real buildings (fg1's slot 2
		// accidentally mixes unit classes), else fall back to loaded IM buildings
		var blists = CurrentLevel.getAvailableBuildings();
		var levelBld = [];
		if (blists && blists[player_type])
		{
			for (var i = 0; i < blists[player_type].length; ++i)
			{
				var cls = blists[player_type][i];
				if (cls && cls.can_build && cls.cell_size)
					levelBld.push(cls);
			}
		}
		var hasCore = levelBld.some(function(c) {
			return c.obj_name === 'Training Facility' || c.obj_name === 'Assembly Plant';
		});
		this.buildable_buildings = hasCore
			? levelBld
			: this._resolveDefaultBuildableBuildings(blists);

		// 2026-12-08 (z, knobs task): AIKnobs.apply() before init() sets
		// the preset's constants AND ucp — keep the preset's build program.
		if (!this.ucp && !(typeof AIKnobs !== 'undefined' && AIKnobs.current))
		{
			this.ucp = this._makeDefaultUCP();
		}
		else if (!this.ucp)
		{
			this.ucp = this._makeDefaultUCP();
		}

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

		// prereq-driven enable flags are per-player — refresh units, buildings, upgrades
		if (typeof InterfaceConstructManager !== 'undefined')
		{
			InterfaceConstructManager._checkArrayAvailability(this.buildables, this.player_type);
			if (this.buildable_buildings && this.buildable_buildings.length)
			{
				InterfaceConstructManager._checkArrayAvailability(this.buildable_buildings, this.player_type);
			}
			InterfaceConstructManager._checkUpgrade(this.player_type);
		}

		// 1. Keep economy & base maintenance alive every tick
		this._manageHarvesters();
		this._maintainBuildings();

		var state = this._scan();

		// 2. Keep forward assault survivors pushing instead of idling in enemy base
		if (state.base_pos)
		{
			this._continueAssault(state.base_pos);
		}

		var decision = this.decide(state);

		for (var i = 0; i < decision.actions.length; ++i)
		{
			var action = decision.actions[i];

			if (action.type === 'defend')
			{
				this._executeDefend(action.pos, state.combat);
			}
			else if (action.type === 'attack')
			{
				this._executeAttack(state.base_pos, state.combat);
			}
			else if (action.type === 'construct')
			{
				this._executeConstruct(action.item, state.base_pos);
			}
			else if (action.type === 'build')
			{
				this._executeBuild(action.item, state.money);
			}
		}

		// 3. Keep factory exits clear so newborns never spawn trapped (D12b)
		this._sweepYard();
	},

	_scan: function()
	{
		var px = this.player_type;
		var counts = {};
		var prices = {};
		var buildings = {};
		var building_in_progress = {};
		var total_units = 0;
		var combat = 0;
		var idle_combat = 0;
		var has_idle_rig = false;
		var hq_pos = null;
		var first_bld_pos = null;
		var first_unit_pos = null;
		var own_buildings = [];
		var energy_potential = 0;
		var i, obj, name, cell;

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
				if (!first_unit_pos && obj.getCell)
				{
					cell = obj.getCell();
					first_unit_pos = { x: cell.x, y: cell.y };
				}
				if (name === 'Construction Rig')
				{
					if (obj.action && obj.action.type === 'build' && obj.action.object)
					{
						building_in_progress[obj.action.object.obj_name] = true;
					}
					else if (obj.state === UNIT_STATE_STAND)
					{
						has_idle_rig = true;
					}
				}
				if (!this._isWorker(name))
				{
					combat++;
					if (obj.state === UNIT_STATE_STAND)
					{
						idle_combat++;
					}
				}
			}
			else
			{
				own_buildings.push(obj);
				if (obj.state === BUILDING_STATE_CONSTRUCTION)
				{
					building_in_progress[name] = true;
				}
				else
				{
					buildings[name] = (buildings[name] || 0) + 1;
				}
				if (obj.is_power_generator && !obj.powered_down)
				{
					energy_potential += (obj.res_max || 1000);
				}
				if (obj.getCell)
				{
					cell = obj.getCell();
					if (!first_bld_pos)
						first_bld_pos = { x: cell.x, y: cell.y };
					if (!hq_pos && name.indexOf('Headquarter') === 0)
						hq_pos = { x: cell.x, y: cell.y };
				}
			}
		}

		// Anchor on HQ first, then any building, then our rig/unit (fixes outer
		// turret stealing base_pos on test1)
		var base_pos = hq_pos || first_bld_pos || first_unit_pos;

		// Units still in THIS player's production queue count toward quotas (D24a)
		var buildable = {};
		var upgradable = {};
		for (i = 0; i < this.buildables.length; ++i)
		{
			obj = this.buildables[i];
			prices[obj.obj_name] = obj.cost;
			buildable[obj.obj_name] = !!obj.enabled[px];
			if (!buildable[obj.obj_name])
			{
				upgradable[obj.obj_name] = this._hasUpgradePathFor(obj);
			}
			var qcount = (typeof ProducingQueue !== 'undefined' && ProducingQueue.getCount)
				? ProducingQueue.getCount(obj, px)
				: (obj.producing_count || 0);
			if (qcount > 0)
			{
				counts[obj.obj_name] = (counts[obj.obj_name] || 0) + qcount;
			}
		}

		// Building availability & prices
		var building_prices = {};
		var buildable_buildings = {};
		for (i = 0; i < this.buildable_buildings.length; ++i)
		{
			obj = this.buildable_buildings[i];
			building_prices[obj.obj_name] = obj.cost;
			buildable_buildings[obj.obj_name] = !!obj.enabled[px];
		}

		var threat_pos = null;
		if (base_pos)
		{
			threat_pos = this._findThreat(base_pos, own_buildings);
		}

		var pl = game.players[px];
		return {
			counts: counts,
			money: pl._money,
			combat: combat,
			idle_combat: idle_combat,
			runs: this._run,
			total_units: total_units,
			base_pos: base_pos,
			threat_pos: threat_pos,
			prices: prices,
			buildable: buildable,
			upgradable: upgradable,
			buildings: buildings,
			building_in_progress: building_in_progress,
			building_prices: building_prices,
			buildable_buildings: buildable_buildings,
			has_idle_rig: has_idle_rig,
			energy_low: pl.energyLow ? pl.energyLow() : false,
			energy_potential: energy_potential,
			energy_current: pl._energy_current || 0,
			has_free_well: base_pos ? (this._findExpansionWell(base_pos) !== null) : false
		};
	},

	// ---- real water/taelon harvesting (D24b) ------------------------------

	_manageHarvesters: function()
	{
		var px = this.player_type;
		var harvesters = [], pads = [], gens = [], wells = [], mines = [];
		var taelonWorkers = 0;
		var k, obj;

		for (k in game.objects)
		{
			obj = game.objects[k];
			if (!obj) continue;
			if (obj.player === px)
			{
				if (!obj.is_building && obj.canHarvest && obj.canHarvest())
				{
					harvesters.push(obj);
					if (obj.state !== UNIT_STATE_STAND && obj._res_type === RESOURCE_TAELON)
						taelonWorkers++;
				}
				else if (obj.is_building && obj.state !== BUILDING_STATE_CONSTRUCTION)
				{
					if (typeof WaterLaunchPadBuilding !== 'undefined' && obj instanceof WaterLaunchPadBuilding)
						pads.push(obj);
					else if (typeof TaelonPowerBuilding !== 'undefined' && obj instanceof TaelonPowerBuilding)
						gens.push(obj);
				}
			}
			else if (obj.is_building && obj.player === PLAYER_NEUTRAL)
			{
				if (typeof WaterWellBuilding !== 'undefined' && obj instanceof WaterWellBuilding && obj.res_now > 10)
					wells.push(obj);
				else if (typeof TaelonMineBuilding !== 'undefined' && obj instanceof TaelonMineBuilding && obj.res_now > 10)
					mines.push(obj);
			}
		}

		for (var i = 0; i < harvesters.length; ++i)
		{
			var h = harvesters[i];
			if (h.state !== UNIT_STATE_STAND) continue;

			// Assign one freighter to Taelon if a power generator needs charge
			var needyGen = null;
			for (var g = 0; g < gens.length; ++g)
			{
				if (gens[g].res_now < gens[g].res_max * 0.85)
				{
					needyGen = gens[g];
					break;
				}
			}
			if (needyGen && mines.length > 0 && taelonWorkers < 1 &&
				(h._res_now === 0 || h._res_type === RESOURCE_TAELON))
			{
				h.orderHarvest(needyGen, false);
				taelonWorkers++;
				continue;
			}

			// Otherwise harvest Water into nearest Water Launch Pad
			if (pads.length > 0 && wells.length > 0 &&
				(h._res_now === 0 || h._res_type === RESOURCE_WATER))
			{
				var pad = this._nearestOf(h.getCell(), pads);
				if (pad)
				{
					h.orderHarvest(pad, false);
					continue;
				}
			}

			// Carrying leftover cargo -> return to matching dropoff
			if (h._res_now > 0)
			{
				if (h._res_type === RESOURCE_TAELON && gens.length > 0)
					h.orderHarvest(this._nearestOf(h.getCell(), gens), false);
				else if (h._res_type === RESOURCE_WATER && pads.length > 0)
					h.orderHarvest(this._nearestOf(h.getCell(), pads), false);
			}
		}
	},

	// ---- base building auto-repair (D24b) ---------------------------------

	_maintainBuildings: function()
	{
		var px = this.player_type;
		var pl = game.players[px];
		if (!pl || !pl.haveEnoughMoney(500))
			return;

		for (var k in game.objects)
		{
			var b = game.objects[k];
			if (!b || !b.is_building || b.player !== px)
				continue;
			if (b.state !== BUILDING_STATE_NORMAL || b._is_repairing || b._proto.is_bridge)
				continue;
			if (b.health < b._proto.health_max * 0.75)
			{
				b.repair();
			}
		}
	},

	// ---- rig-driven construction (D24b) -----------------------------------

	_executeConstruct: function(item_name, base_pos)
	{
		var proto = this._buildingProtoByName(item_name);
		if (!proto || !proto.enabled[this.player_type])
		{
			return false;
		}
		if (!game.players[this.player_type].haveEnoughMoney(proto.cost))
		{
			return false;
		}

		var rig = this._findIdleRig();
		if (!rig)
		{
			return false;
		}

		var anchor = this._pickBuildAnchor(proto, base_pos || rig.getCell());
		var site = this._findBuildSite(proto, anchor, rig);
		if (!site && base_pos && (anchor.x !== base_pos.x || anchor.y !== base_pos.y))
		{
			// Fallback near base center if preferred anchor (well/front) was crowded
			site = this._findBuildSite(proto, base_pos, rig);
		}
		if (!site)
		{
			return false;
		}

		return rig.orderBuild(site.x, site.y, proto);
	},

	_findIdleRig: function()
	{
		for (var k in game.objects)
		{
			var u = game.objects[k];
			if (u && !u.is_building && u.player === this.player_type &&
				u._proto && u._proto.obj_name === 'Construction Rig' &&
				u.state === UNIT_STATE_STAND &&
				!(u.action && u.action.type === 'build'))
			{
				return u;
			}
		}
		return null;
	},

	_pickBuildAnchor: function(proto, base_pos)
	{
		var name = proto.obj_name;
		if (name === 'Water Launch Pad')
		{
			var well = this._findExpansionWell(base_pos);
			if (well)
			{
				var wc = well.getCell();
				// Bias slightly toward base so pad is close to well AND defensible
				var dx = base_pos.x - wc.x, dy = base_pos.y - wc.y;
				var dist = Math.sqrt(dx * dx + dy * dy) || 1;
				return {
					x: Math.round(wc.x + (dx / dist) * Math.min(4, dist)),
					y: Math.round(wc.y + (dy / dist) * Math.min(4, dist))
				};
			}
		}
		if (name === 'Taelon Power Generator' && typeof TaelonMineBuilding !== 'undefined')
		{
			var mine = game.findNearestInstance(TaelonMineBuilding, PLAYER_NEUTRAL, base_pos.x, base_pos.y);
			if (mine)
			{
				var mc = mine.getCell();
				return {
					x: Math.round(base_pos.x * 0.65 + mc.x * 0.35),
					y: Math.round(base_pos.y * 0.65 + mc.y * 0.35)
				};
			}
		}
		if (name === 'Plasma Turret' || name === 'Laser Turret')
		{
			var enemy = this._nearestEnemyTo(base_pos, true);
			if (enemy && enemy.getCell)
			{
				var ec = enemy.getCell();
				var ex = ec.x - base_pos.x, ey = ec.y - base_pos.y;
				var ed = Math.sqrt(ex * ex + ey * ey) || 1;
				return {
					x: Math.round(base_pos.x + (ex / ed) * 10),
					y: Math.round(base_pos.y + (ey / ed) * 10)
				};
			}
		}
		return base_pos;
	},

	_findBuildSite: function(proto, anchor, rig)
	{
		var rigCell = rig.getCell();
		var isProd = (proto.obj_name.indexOf('Headquarter') === 0 ||
			proto.obj_name.indexOf('Training') !== -1 ||
			proto.obj_name.indexOf('Assembly') !== -1);

		// Two passes: pass 0 enforces a 1-cell corridor around existing buildings
		// (D11b exit safety); pass 1 relaxes building spacing if space is tight.
		for (var pass = 0; pass < 2; ++pass)
		{
			var maxR = (pass === 0) ? 14 : 22;
			var minRing = isProd ? (pass === 0 ? 4 : 2) : 2;
			for (var r = 0; r <= maxR; ++r)
			{
				for (var dx = -r; dx <= r; ++dx)
				{
					for (var dy = -r; dy <= r; ++dy)
					{
						if (Math.abs(dx) !== r && Math.abs(dy) !== r)
							continue;
						var cx = anchor.x + dx - Math.floor(proto.cell_size.x / 2);
						var cy = anchor.y + dy - Math.floor(proto.cell_size.y / 2);

						if (!AbstractBuilding.canBuild(proto, cx, cy, rig.uid, this.player_type))
							continue;
						if (!this._hasFreeExitRing(proto, cx, cy, minRing, pass === 0))
							continue;

						// Confirm the rig can actually walk to this site (no crossing rivers)
						var stand = PathFinder.findNearestStandCell(cx + proto.cell_padding.x, cy + proto.cell_padding.y);
						if (!stand)
							continue;
						if (rigCell.x !== stand.x || rigCell.y !== stand.y)
						{
							var path = PathFinder.findPath(rigCell.x, rigCell.y, stand.x, stand.y, MOVE_MODE_GROUND, false);
							if (!path || path.length === 0)
								continue;
						}
						return { x: cx, y: cy };
					}
				}
			}
		}
		return null;
	},

	// D11b invariant: never drop a building without free exit cells around it,
	// and on pass 0 avoid kissing another building's footprint so corridors stay open.
	_hasFreeExitRing: function(proto, x, y, minEmpty, avoidAdjacentBuilding)
	{
		var empty = 0;
		var x1 = x - 1, y1 = y - 1;
		var x2 = x + proto.cell_size.x, y2 = y + proto.cell_size.y;

		for (var cx = x1; cx <= x2; ++cx)
		{
			for (var cy = y1; cy <= y2; ++cy)
			{
				if (cx > x1 && cx < x2 && cy > y1 && cy < y2)
					continue;
				if (!MapCell.isCorrectX(cx) || !MapCell.isCorrectY(cy))
					continue;
				var cell = CurrentLevel.map_cells[cx][cy];
				if (avoidAdjacentBuilding && cell.type === CELL_TYPE_BUILDING)
					return false;
				if (cell.type === CELL_TYPE_EMPTY)
					empty++;
			}
		}
		return empty >= (minEmpty || 2);
	},

	_findExpansionWell: function(base_pos)
	{
		if (typeof WaterWellBuilding === 'undefined')
			return null;

		var myPads = [], wells = [], k, obj;
		for (k in game.objects)
		{
			obj = game.objects[k];
			if (!obj || !obj.is_building) continue;
			if (obj.player === this.player_type &&
				typeof WaterLaunchPadBuilding !== 'undefined' &&
				obj instanceof WaterLaunchPadBuilding)
			{
				myPads.push(obj.getCell());
			}
			else if (obj.player === PLAYER_NEUTRAL &&
				obj instanceof WaterWellBuilding && obj.res_now > 50)
			{
				var wcell = obj.getCell();
				if (typeof CurrentLevel === 'undefined' || !CurrentLevel.map_cells ||
					!CurrentLevel.map_cells[wcell.x + 1] ||
					CurrentLevel.map_cells[wcell.x + 1][wcell.y + 1].type === CELL_TYPE_EMPTY)
				{
					wells.push(obj);
				}
			}
		}

		// Pick closest water well that doesn't already have one of our pads within 12 cells
		var best = null, bestD = Infinity;
		for (var i = 0; i < wells.length; ++i)
		{
			var wc = wells[i].getCell();
			var claimed = false;
			for (var p = 0; p < myPads.length; ++p)
			{
				var pdx = wc.x - myPads[p].x, pdy = wc.y - myPads[p].y;
				if (pdx * pdx + pdy * pdy <= 144)
				{
					claimed = true;
					break;
				}
			}
			if (claimed) continue;
			var dx = wc.x - base_pos.x, dy = wc.y - base_pos.y;
			var d = dx * dx + dy * dy;
			if (d < bestD)
			{
				bestD = d;
				best = wells[i];
			}
		}
		return best;
	},

	// ---- unit production & upgrades ---------------------------------------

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

	_hasUpgradePathFor: function(proto, depth)
	{
		if (!proto || !proto.require_building || (depth || 0) > 3)
		{
			return false;
		}
		depth = (depth || 0) + 1;

		for (var i = 0; i < proto.require_building.length; ++i)
		{
			var req = proto.require_building[i];
			if (req.count && req.count[this.player_type] > 0)
				continue;

			// Can any existing building upgrade into req (directly or recursively)?
			var found = false;
			for (var k in game.objects)
			{
				var b = game.objects[k];
				if (b && b.is_building && b.player === this.player_type &&
					b._proto && b._proto.upgrade_to === req)
				{
					found = true;
					break;
				}
			}
			if (found) return true;
			if (this._hasUpgradePathFor(req, depth)) return true;
		}
		return false;
	},

	// v1.1: the UCP wants an upgrade-gated unit -> spend on the building
	// upgrade that unlocks it. One link per strategy tick; recurses into
	// gated prereqs (depth 3).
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

	// ---- combat execution -------------------------------------------------

	// 2026-12-08 (z, D24b): WeaponHolder.canAttackTarget() requires the
	// {type:'object', objid:uid} descriptor — raw game objects were silently
	// rejected by orderAttack() since D10!
	_makeTarget: function(obj)
	{
		if (!obj) return null;
		if (obj.type === 'object' && obj.objid !== undefined) return obj;
		return { type: 'object', objid: obj.uid };
	},

	_executeDefend: function(pos)
	{
		var target = this._nearestEnemyTo(pos, false);
		if (!target)
		{
			return; // threat died to the turrets already
		}

		this.posture = 'defend';
		var desc = this._makeTarget(target);
		var units = this._idleCombatUnits();
		for (var i = 0; i < units.length; ++i)
		{
			units[i].orderAttack(desc, false);
		}
	},

	// Forward assault continuation: combat units already deep outside our base
	// (>22 cells from home) that finished killing a target keep pushing onto
	// the next enemy instead of parking idly in enemy territory.
	_continueAssault: function(base_pos)
	{
		var units = this._idleCombatUnits();
		if (units.length === 0) return;

		for (var i = 0; i < units.length; ++i)
		{
			var u = units[i];
			var c = u.getCell();
			var dx = c.x - base_pos.x, dy = c.y - base_pos.y;
			if (dx * dx + dy * dy > 484) // > 22 cells from home base
			{
				var next = this._nearestEnemyTo(c, false);
				if (next)
				{
					u.orderAttack(this._makeTarget(next), false);
				}
			}
		}
	},

	// Legacy fallback yard rect & staging cell (used when no own buildings
	// exist yet, e.g. test-upgrades.js unit stubs). Live bases compute their
	// own dynamic factory yard and rally point automatically (D24b).
	YARD_RECT: { x1: 57, y1: 105, x2: 75, y2: 119 },
	STAGING_CELL: { x: 64, y: 103 },

	_sweepYard: function()
	{
		var rect = null, staging = null;
		var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		var hasFactory = false;
		var k, obj, cell;

		for (k in game.objects)
		{
			obj = game.objects[k];
			if (!obj || !obj.is_building || obj.player !== this.player_type || !obj.getCell)
				continue;
			var bn = obj._proto ? obj._proto.obj_name : '';
			if (bn.indexOf('Headquarter') === 0 ||
				bn.indexOf('Training') !== -1 ||
				bn.indexOf('Assembly') !== -1)
			{
				hasFactory = true;
				cell = obj.getCell();
				var sz = obj._proto.cell_size || { x: 4, y: 4 };
				if (cell.x - 1 < minX) minX = cell.x - 1;
				if (cell.y - 1 < minY) minY = cell.y - 1;
				if (cell.x + sz.x + 1 > maxX) maxX = cell.x + sz.x + 1;
				if (cell.y + sz.y + 1 > maxY) maxY = cell.y + sz.y + 1;
			}
		}

		if (hasFactory)
		{
			rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
			var midX = Math.round((minX + maxX) / 2);
			var midY = Math.round((minY + maxY) / 2);
			var enemy = this._nearestEnemyTo({ x: midX, y: midY }, true);
			var sx = midX, sy = (minY > 3) ? (minY - 2) : (maxY + 2);
			if (enemy && enemy.getCell)
			{
				var ec = enemy.getCell();
				var dx = ec.x - midX, dy = ec.y - midY;
				var dist = Math.sqrt(dx * dx + dy * dy) || 1;
				var halfSpan = Math.max(maxX - minX, maxY - minY) / 2 + 3;
				sx = Math.round(midX + (dx / dist) * halfSpan);
				sy = Math.round(midY + (dy / dist) * halfSpan);
			}
			if (typeof PathFinder !== 'undefined' && PathFinder.findNearestEmptyCell &&
				typeof MapCell !== 'undefined' && typeof CurrentLevel !== 'undefined')
			{
				sx = Math.max(1, Math.min(CurrentLevel.size.x - 2, sx));
				sy = Math.max(1, Math.min(CurrentLevel.size.y - 2, sy));
				staging = PathFinder.findNearestEmptyCell(sx, sy, MOVE_MODE_GROUND) || { x: sx, y: sy };
			}
			else
			{
				staging = { x: sx, y: sy };
			}
		}
		else
		{
			rect = this.YARD_RECT;
			staging = this.STAGING_CELL;
		}

		for (k in game.objects)
		{
			var u = game.objects[k];
			if (!u || u.is_building || u.player !== this.player_type ||
				u.state !== UNIT_STATE_STAND)
			{
				continue;
			}
			// Never shoo harvesters or rigs executing a build order
			if (u.canHarvest && u.canHarvest()) continue;
			if (u.action && u.action.type === 'build') continue;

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
		var units = this._idleCombatUnits();
		if (units.length === 0)
		{
			return;
		}

		var anchor = base_pos || units[0].getCell();
		var target = this._nearestEnemyTo(anchor, true);
		if (!target)
		{
			return;
		}

		this.posture = 'attack';
		var desc = this._makeTarget(target);
		for (var i = 0; i < units.length; ++i)
		{
			units[i].orderAttack(desc, false);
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

	_nearestOf: function(pos, list)
	{
		var best = null, bestD = Infinity;
		for (var i = 0; i < list.length; ++i)
		{
			var c = list[i].getCell();
			var dx = c.x - pos.x, dy = c.y - pos.y;
			var d = dx * dx + dy * dy;
			if (d < bestD)
			{
				bestD = d;
				best = list[i];
			}
		}
		return best;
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

	_findThreat: function(base_pos, own_buildings)
	{
		var r2 = this.DEFEND_RADIUS * this.DEFEND_RADIUS;
		var bldR2 = 64; // 8 cells around any owned building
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
			if (own_buildings)
			{
				for (var b = 0; b < own_buildings.length; ++b)
				{
					var bc = own_buildings[b].getCell();
					var bdx = cell.x - bc.x, bdy = cell.y - bc.y;
					if (bdx * bdx + bdy * bdy <= bldR2)
					{
						return { x: cell.x, y: cell.y };
					}
				}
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

	_buildingProtoByName: function(item_name)
	{
		for (var i = 0; i < this.buildable_buildings.length; ++i)
		{
			if (this.buildable_buildings[i].obj_name === item_name)
			{
				return this.buildable_buildings[i];
			}
		}
		return null;
	},

	_isLoadedInLevel: function(cls, lists)
	{
		if (!lists) return true;
		for (var p in lists)
		{
			if (lists[p] && lists[p].indexOf(cls) !== -1)
				return true;
		}
		return false;
	},

	_resolveDefaultBuildables: function(ulists)
	{
		var out = [];
		for (var i = 0; i < this.DEFAULT_BUILDABLE_NAMES.length; ++i)
		{
			var cls = window[this.DEFAULT_BUILDABLE_NAMES[i]];
			if (cls && this._isLoadedInLevel(cls, ulists))
			{
				out.push(cls);
			}
		}
		return out;
	},

	_resolveDefaultBuildableBuildings: function(blists)
	{
		var out = [];
		for (var i = 0; i < this.DEFAULT_BUILDING_NAMES.length; ++i)
		{
			var cls = window[this.DEFAULT_BUILDING_NAMES[i]];
			if (cls && this._isLoadedInLevel(cls, blists))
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
