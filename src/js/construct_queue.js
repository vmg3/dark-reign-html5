var ProducingQueue = {
	_queue: {},
	_state: {},

	init: function () {
		this.reset();
	},

	reset: function () {
		this._queue = {};
		this._state = {};
	},

	_key: function (obj) {
		return obj.resource_key || obj.obj_name;
	},

	// 2026-12-08 (z, D24a): per-player production state (retired the 2013
	// shared-proto producing_count/producing_progress/producing_player fields
	// so human and AI can build the same unit concurrently without colliding).
	getState: function (obj, player) {
		player = player || PLAYER_HUMAN;
		if (!this._state[player])
			this._state[player] = {};
		var k = this._key(obj);
		if (!this._state[player][k]) {
			this._state[player][k] = {
				count: 0,
				progress: 0,
				paused: false,
				building_id: 0
			};
		}
		return this._state[player][k];
	},

	getCount: function (obj, player) {
		return this.getState(obj, player).count;
	},

	getProgress: function (obj, player) {
		return this.getState(obj, player).progress;
	},

	isPaused: function (obj, player) {
		return this.getState(obj, player).paused;
	},

	addProduction: function(obj, player)
	{
		player = player || PLAYER_HUMAN;
		var isHuman = (player == PLAYER_HUMAN);

		if (!obj.enabled || !obj.enabled[player])
		{
			if (isHuman)
				game.resources.play('cant_build');
			return false;
		}

		var st = this.getState(obj, player);

		if (st.paused)
		{
			st.paused = false;
			return true;
		}

		if (st.count >= 11)
			return false;

		if (!game.players[player].haveEnoughMoney(obj.cost))
		{
			if (isHuman)
			{
				game.resources.play('cant_build');
				InterfaceSoundQueue.addIfEmpty('insufficient_credits');
			}
			return false;
		}

		var host = (st.count > 0 && game.objects[st.building_id] && game.objects[st.building_id].player == player)
			? game.objects[st.building_id]
			: null;

		if (!host)
		{
			// Only the human player routes production to a selected factory;
			// AI players must never be blocked or hijacked by human selection.
			if (isHuman && game.selected_objects.length == 1 && game.selected_info.is_building)
			{
				var sel = game.objects[game.selected_objects[0]];
				if (!sel || sel.player != player || !AbstractBuilding.canSelectedProduce(obj))
					return false;
				host = sel;
			}
			else
			{
				// 2026-12-06 (z, D16): no factory of this type alive — refuse cleanly.
				host = game.findCompatibleInstance(obj.construction_building, player);
				if (!host)
				{
					if (isHuman)
						game.resources.play('cant_build');
					return false;
				}
			}
			st.building_id = host.uid;
		}

		var announce = isHuman && (this._getTotalProducingCount(PLAYER_HUMAN) == 0);

		st.count++;

		if (typeof this._queue[st.building_id] == 'undefined')
			this._queue[st.building_id] = [];

		if (announce)
			InterfaceSoundQueue.addIfEmpty('unit_generation_in_progress');

		this._queue[st.building_id].push({ proto: obj, player: player });
		return true;
	},

	_getTotalProducingCount: function(player)
	{
		var i, j, cnt = 0;
		for (i in this._queue)
		{
			if (player === undefined)
			{
				cnt += this._queue[i].length;
			}
			else
			{
				for (j = 0; j < this._queue[i].length; ++j)
					if (this._queue[i][j].player == player)
						cnt++;
			}
		}
		return cnt;
	},

	pauseProduction: function(obj, player)
	{
		player = player || PLAYER_HUMAN;
		var st = this.getState(obj, player);

		if (st.count == 0)
			return;

		if (st.paused)
			this._cancelProduction(obj, player);
		else
			st.paused = true;
	},

	getProductionInfo: function(build_id)
	{
		if (!this._queue[build_id] || this._queue[build_id].length == 0)
			return { progress: 0, name: '' };

		var entry = this._queue[build_id][0];
		var st = this.getState(entry.proto, entry.player);
		var name = entry.proto.obj_name;

		if (st.paused)
			name += ' - paused';

		return {
			progress: st.progress / entry.proto.construction_time,
			name: name
		};
	},

	run: function()
	{
		for (var i in this._queue)
		{
			if (!this._queue[i] || this._queue[i].length == 0)
				continue;

			if (game.objects[i] === undefined)
			{
				this._buildingDisapear(i);
				continue;
			}

			// 2026-12-07 (z, D23): a powered-down facility produces
			// nothing — the queue waits until it's re-powered.
			if (game.objects[i].powered_down)
				continue;

			var entry = this._queue[i][0];
			var obj = entry.proto;
			var player = entry.player;
			var st = this.getState(obj, player);
			var step, money;

			if (st.paused)
				continue;

			if (game.objects[i].state == BUILDING_STATE_PRODUCING)
			{
				if (game.debug.quick_build || (st.progress >= obj.construction_time))
				{
					st.count = Math.max(0, st.count - 1);
					st.progress = 0;
					this._queue[i].shift();

					game.objects[i].produce(obj);

					if (this._queue[i].length == 0)
						game.objects[i].state = BUILDING_STATE_NORMAL;

					continue;
				}

				step = Math.min(1, obj.construction_time - st.progress);

				// 2026-12-07 (z, D23): manual p.41 — "your units are
				// produced slowly" when the base is under power. Half
				// rate; the credit drain slows to match.
				var payer = game.players[player];
				if (payer.energyLow())
					step *= LOW_POWER_PRODUCTION_FACTOR;

				money = step * (obj.cost / obj.construction_time);

				if (!payer.haveEnoughMoney(money))
					continue;

				payer.decMoney(money);
				st.progress += step;
			}
			else
			{
				if (game.objects[i].state == BUILDING_STATE_NORMAL)
					game.objects[i].state = BUILDING_STATE_PRODUCING;
			}
		}
	},

	_buildingDisapear: function(i)
	{
		var q = this._queue[i];
		delete this._queue[i];
		if (!q || q.length == 0)
			return;

		var headSt = this.getState(q[0].proto, q[0].player);
		headSt.progress = 0;

		for (var j = 0; j < q.length; ++j)
		{
			var entry = q[j];
			var st = this.getState(entry.proto, entry.player);
			var host = game.findCompatibleInstance(entry.proto.construction_building, entry.player);
			if (host !== null)
			{
				st.building_id = host.uid;
				if (typeof this._queue[host.uid] == 'undefined')
					this._queue[host.uid] = [];
				this._queue[host.uid].push(entry);
			}
			else
			{
				st.progress = 0;
				st.count = 0;
				st.paused = false;
				st.building_id = 0;
			}
		}
	},

	_cancelProduction: function(obj, player)
	{
		player = player || PLAYER_HUMAN;
		var st = this.getState(obj, player);
		var building = game.objects[st.building_id], new_arr = [];

		// 2026-12-06 (manual p.39): refund whatever money has gone toward
		// building the cancelled unit.
		var payer = game.players[player];
		payer.addMoney(Math.round((st.progress / obj.construction_time) * obj.cost));

		st.progress = 0;
		st.count = 0;
		st.paused = false;
		st.building_id = 0;

		if (building && this._queue[building.uid])
		{
			if (this._queue[building.uid][0] &&
				this._queue[building.uid][0].proto == obj &&
				this._queue[building.uid][0].player == player)
			{
				if (building.state == BUILDING_STATE_PRODUCING)
					building.state = BUILDING_STATE_NORMAL;
			}

			for (var i = 0; i < this._queue[building.uid].length; ++i)
			{
				var entry = this._queue[building.uid][i];
				if (entry.proto != obj || entry.player != player)
					new_arr.push(entry);
			}
			this._queue[building.uid] = new_arr;
		}
	},

	// 2026-12-06 (manual p.39): Shift + right-click on a build-menu icon
	// cancels that unit's whole queue, refunds included.
	cancelQueue: function(obj, player)
	{
		player = player || PLAYER_HUMAN;
		var st = this.getState(obj, player);
		var refunded = 0, cancelled = 0;

		for (var i in this._queue)
		{
			if (!this._queue[i] || this._queue[i].length == 0)
				continue;

			var kept = [];
			for (var j = 0; j < this._queue[i].length; ++j)
			{
				var entry = this._queue[i][j];
				if (entry.proto != obj || entry.player != player)
				{
					kept.push(entry);
					continue;
				}
				if (cancelled === 0)
					refunded += Math.round((st.progress / obj.construction_time) * obj.cost);
				cancelled++;
			}

			if (kept.length != this._queue[i].length)
			{
				this._queue[i] = kept;
				if (this._queue[i].length == 0 && game.objects[i] && game.objects[i].state == BUILDING_STATE_PRODUCING)
					game.objects[i].state = BUILDING_STATE_NORMAL;
			}
		}

		if (cancelled)
		{
			st.progress = 0;
			st.count = 0;
			st.paused = false;
			st.building_id = 0;
			game.players[player].addMoney(refunded);
		}
	}
};

if (typeof module !== 'undefined' && module.exports)
	module.exports = ProducingQueue;
