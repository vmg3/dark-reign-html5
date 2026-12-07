var ProducingQueue = {
	_queue: {},

	init: function () {
		this.run()
	},
		
	//@todo Separate functionality by players
	addProduction: function(obj, player) 
	{
		// 2026-11-29 (D10): player-aware — StrategyAI queues for COMPUTER1
		player = player || PLAYER_HUMAN;

		if (!obj.enabled[player])
		{
			game.resources.play('cant_build');
			return;
		}
		
		if (obj.producing_paused)
		{
			obj.producing_paused = false;
			return;
		}
		
		if (obj.producing_count >= 11)
			return;
		
		if (!game.players[player].haveEnoughMoney(obj.cost))
		{
			game.resources.play('cant_build');
			InterfaceSoundQueue.addIfEmpty('insufficient_credits');
			return;
		}
		
		if (obj.producing_count == 0)
		{
			if (game.selected_objects.length==1 && game.selected_info.is_building)
			{
				if (!AbstractBuilding.canSelectedProduce(obj))
					return;
				obj.producing_building_id = game.objects[game.selected_objects[0]].uid;
			}
			else
			{
				// 2026-12-06 (z, D16): no factory of this type alive (it died
				// between drawing the panel and this click) used to throw on
				// .uid of null. Refuse the order the same way as no-money.
				var host = game.findCompatibleInstance(obj.construction_building, player);
				if (!host)
				{
					game.resources.play('cant_build');
					return;
				}
				obj.producing_building_id = host.uid;
			}
		}
		
		obj.producing_count++;
		obj.producing_player = player;
		
		if (typeof this._queue[obj.producing_building_id] == 'undefined')
			this._queue[obj.producing_building_id] = [];
		
		if (this._getTotalProducingCount() == 0)
			InterfaceSoundQueue.addIfEmpty('unit_generation_in_progress');
		
		this._queue[obj.producing_building_id].push(obj);
	},
		
	_getTotalProducingCount: function()
	{
		var i, cnt = 0;
		for (i in this._queue)
			cnt += this._queue[i].length;
		
		return cnt;
	},
	
	pauseProduction: function(obj) 
	{
		if (!obj.enabled)
			return;
		
		if (obj.producing_count == 0)
			return;
		
		if (obj.producing_paused)
			this._cancelProduction(obj);
		else
			obj.producing_paused = true;
	},
		
	getProductionInfo: function(build_id) 
	{
		var name = this._queue[build_id][0].obj_name;
		
		if (this._queue[build_id][0].producing_paused)
			name += ' - paused';
		
		return {
			progress: this._queue[build_id][0].producing_progress / this._queue[build_id][0].construction_time,
			name: name
		};
	},
	
	run: function()
	{
		for (var i in this._queue)
		{
			if (this._queue[i].length > 0)
			{
				if (game.objects[i] === undefined)
				{
					this._buildingDisapear(i);
					return;
				}

				// 2026-12-07 (z, D23): a powered-down facility produces
				// nothing — the queue waits until it's re-powered.
				if (game.objects[i].powered_down)
					continue;

				var step, money, obj = this._queue[i][0];

				if (obj.producing_paused)
					continue;

				if (game.objects[i].state == BUILDING_STATE_PRODUCING)
				{
					if (game.debug.quick_build || (obj.producing_progress >= obj.construction_time))
					{
						obj.producing_count--;
						obj.producing_progress = 0;
						this._queue[i].shift();

						game.objects[i].produce(obj);

						if (this._queue[i].length == 0)
							game.objects[i].state = BUILDING_STATE_NORMAL;

						continue;
					}

					step = Math.min(1, obj.construction_time - obj.producing_progress);
					money = step * (obj.cost / obj.construction_time);

					// 2026-12-07 (z, D23): manual p.41 — "your units are
					// produced slowly" when the base is under power. Half
					// rate; the credit drain slows to match.
					var payer = game.players[obj.producing_player || PLAYER_HUMAN];
					if (payer.energyLow())
						step *= LOW_POWER_PRODUCTION_FACTOR;

					// 2026-11-29 (D10): charge whoever queued the unit
					if (!payer.haveEnoughMoney(money))
						continue;

					payer.decMoney(money);
					obj.producing_progress += step;
				}
				else
				{
					if (game.objects[i].state == BUILDING_STATE_NORMAL)
						game.objects[i].state = BUILDING_STATE_PRODUCING;
				}
			}
		}
	},
		
	_buildingDisapear: function(i)
	{
		var obj, j;
		
		this._queue[i][0].producing_progress = 0;
		obj = game.findCompatibleInstance(this._queue[i][0].construction_building, this._queue[i][0].producing_player || PLAYER_HUMAN);
		if (obj !== null)
		{
			//transfere production queue to another building
			for (j in this._queue[i])
				this._queue[i][j].producing_building_id = obj.uid;
			
			if (typeof this._queue[obj.uid] == 'undefined')
				this._queue[obj.uid] = [];
			
			this._queue[obj.uid] = this._queue[obj.uid].concat(this._queue[i]);
		}
		else
		{
			//Cancel production
			for (j in this._queue[i])
			{
				this._queue[i][j].producing_progress = 0;
				this._queue[i][j].producing_count = 0;
				this._queue[i][j].producing_paused = false;
			}
		}
		delete this._queue[i];
	},
	
	_cancelProduction: function(obj) 
	{
		var building = game.objects[obj.producing_building_id], new_arr = [];
		
		// 2026-12-06 (manual p.39): "When you cancel a unit in production,
		// you are refunded whatever money has gone toward building that
		// unit." The port used to just zero the progress and pocket the
		// difference.
		var payer = game.players[obj.producing_player || PLAYER_HUMAN];
		payer.addMoney(Math.round((obj.producing_progress / obj.construction_time) * obj.cost));
		
		obj.producing_progress = 0;
		obj.producing_count = 0;
		obj.producing_paused = false;
		
		if (this._queue[building.uid][0] == obj)
		{
			if (building.state == BUILDING_STATE_PRODUCING)
				building.state = BUILDING_STATE_NORMAL;
		}
		
		for (var i in this._queue[building.uid])
		{
			if (this._queue[building.uid][i] != obj)
				new_arr.push(this._queue[building.uid][i]);
		}
		this._queue[building.uid] = new_arr;
	},
	
	// 2026-12-06 (manual p.39): Shift + right-click on a build-menu icon
	// cancels that unit's whole queue, refunds included.
	cancelQueue: function(obj)
	{
		var refunded = 0, cancelled = 0;
		
		for (var i in this._queue)
		{
			if (!this._queue[i] || this._queue[i].length == 0)
				continue;
			
			var kept = [];
			for (var j = 0; j < this._queue[i].length; ++j)
			{
				var queued = this._queue[i][j];
				if (queued != obj)
				{
					kept.push(queued);
					continue;
				}
				refunded += Math.round((queued.producing_progress / queued.construction_time) * queued.cost);
				cancelled++;
				queued.producing_progress = 0;
				queued.producing_paused = false;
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
			obj.producing_count = 0;
			game.players[obj.producing_player || PLAYER_HUMAN].addMoney(refunded);
		}
	}
};