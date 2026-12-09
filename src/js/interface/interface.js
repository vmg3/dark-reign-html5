var InterfaceGUI = {
	_current_tab: 'panel_build',
		
	preloadImages: function(level_data)
	{
		//-- CSS --
		game.resources.addImage('css1', 'images/interface/load-screen.png');
		game.resources.addImage('css2', 'images/interface/load-bar.png');
		game.resources.addImage('css3', 'images/interface/money.png');
		game.resources.addImage('css4', 'images/interface/topbuttons.png');
		game.resources.addImage('css5', 'images/interface/money_numbers.png');
		game.resources.addImage('css6', 'images/interface/menutabs.png');
		game.resources.addImage('css7', 'images/interface/panel.png');
		game.resources.addImage('css8', 'images/interface/unit_box.png');
		game.resources.addImage('css9', 'images/interface/b_buttons.png');
		game.resources.addImage('css10', 'images/interface/minimap.png');
		game.resources.addImage('css11', 'images/interface/switches.png');
		game.resources.addImage('css12', 'images/interface/metrics.png');
		game.resources.addImage('css13', 'images/interface/buttons.png');
		game.resources.addImage('css14', 'images/interface/menu_icons.png');
		game.resources.addImage('css15', 'images/interface/slider_box.png');
		game.resources.addImage('css16', 'images/interface/slide_scale.png');
		game.resources.addImage('css17', 'images/interface/title.png');
		game.resources.addImage('css18', 'images/interface/order_check.png');
		game.resources.addImage('css19', 'images/interface/checkbox.png');
		//---------
		game.resources.addImage('map-tiles', 'images/levels/'+level_data.tiles);
		game.resources.addImage('minimap', 'images/levels/'+level_data.minimap.image);
		game.resources.addImage('font', 'images/font.png');
	},

	drawMenu: function() {

		$('#menu_pause img')
			.attr('src', game.fontDraw.getDataUrl('Pause game'))
		$('#menu_restart img')
			.attr('src', game.fontDraw.getDataUrl('Restart game'))
		$('#menu_quit img')
			.attr('src', game.fontDraw.getDataUrl('Quit game'))
		$('#menu_fullscreen img')
			.attr('src', game.fontDraw.getDataUrl('Toggle full-screen'))
		$('#menu_pause_music img')
			.attr('src', game.fontDraw.getDataUrl('Pause music'))

		$('#panel_paths img')
			.attr('src', game.fontDraw.getDataUrl('"Paths" Not Available'))
		$('#panel_comms img')
			.attr('src', game.fontDraw.getDataUrl('"Comms" Not Available'))

		this.syncEnemyPicker();
	},

	// 2026-12-08 (z, D24c): populate and sync the in-game Menu enemy commander selector
	syncEnemyPicker: function() {
		var $sel = $('#menu_enemy_ai');
		if (!$sel.length || typeof AIKnobs === 'undefined')
			return;
		if (!$sel.children().length) {
			var keys = AIKnobs.list();
			for (var i = 0; i < keys.length; ++i) {
				var k = keys[i];
				$('<option></option>').val(k).text(AIKnobs.presets[k].label).appendTo($sel);
			}
			$sel.on('change', function() {
				var val = $(this).val();
				if (game && game.setEnemyAI)
					game.setEnemyAI(val);
				this.blur();
			});
		}
		var brain = (game && game.aiBrains && game.aiBrains.length)
			? game.aiBrains[game.aiBrains.length - 1]
			: (typeof StrategyAI !== 'undefined' ? StrategyAI : null);
		var cur = (brain && brain.presetName) || AIKnobs.current || AIKnobs.DEFAULT;
		$sel.val(cur);

		// 2026-12-10 (z, D25): campaign difficulty select — Easy/Normal/Hard
		// maps to an AIKnobs preset, persists across missions. Campaign
		// missions default to EASY (Parker play-test: "the difficulty is
		// insane... there needs to be a learning curve or proper easy,
		// novice mode"). The enemy commander picker above stays free for
		// personality swaps; this select is the difficulty ladder.
		var $diff = $('#menu_difficulty');
		if ($diff.length && !$diff.data('bound')) {
			$diff.data('bound', true);
			$diff.on('change', function() {
				var val = $(this).val();
				localStorage.setItem('dr_campaign_difficulty', val);
				var presetMap = { easy: 'recruit', normal: 'radec', hard: 'trilkin' };
				if (game && game.setEnemyAI)
					game.setEnemyAI(presetMap[val] || 'radec');
				this.blur();
			});
		}
		$diff.val(localStorage.getItem('dr_campaign_difficulty') || 'easy');
	},

	toggleFullScreen: function() {
	  if (!document.fullscreenElement) {
	    document.documentElement.requestFullscreen();
	  } else if (document.exitFullscreen) {
	    document.exitFullscreen();
	  }
	},
		
	tabChanged: function(tab_id)
	{
		this._current_tab = tab_id;
		this.updateOrdersTab();
	},
		
	updateOrdersTab: function()
	{
		if (this._current_tab != 'panel_orders')
			return;
		
		var i, info = game.selected_info.tactic_info, keys = ['pursuit', 'tolerance', 'independance'];
		
		(info.order == TACTIC_ORDER_SCOUT) ? $('#order_scout_chk').addClass('checked') : $('#order_scout_chk').removeClass('checked');
		(info.order == TACTIC_ORDER_HARASS) ? $('#order_harass_chk').addClass('checked') : $('#order_harass_chk').removeClass('checked');
		(info.order == TACTIC_ORDER_SND) ? $('#order_snd_chk').addClass('checked') : $('#order_snd_chk').removeClass('checked');
		
		$('#order_options .dk-order-chk').removeClass('checked');
		if (info.order == TACTIC_ORDER_DEFAULT)
		{
			for (i in keys)
			{
				if (info[keys[i]] == 0)
					continue;
				$('#order_'+keys[i]+'_'+info[keys[i]]).addClass('checked');
			}
		}
	},
		
	changeDefaultTactic: function()
	{
		if (game.selected_objects.length==0)
			return;
		
		var info = game.selected_info.tactic_info;
		if (info.pursuit==0 || info.tolerance==0 || info.independance==0)
			return;
		
		game.players[PLAYER_HUMAN].default_tactic = {
			order: TACTIC_ORDER_DEFAULT,
			pursuit: info.pursuit,
			tolerance: info.tolerance,
			independance: info.independance
		};
	},
		
	ordersChange: function(order, type, val)
	{
		if (game.selected_objects.length==0)
			return;
		this._changeSelectionOrders(order, type, val);
		
		game.rebuildSelectionInfo(true);
	},
		
	orderChangePredefinedSet: function(set)
	{
		if (game.selected_objects.length==0)
			return;
		
		this._changeSelectionOrders(TACTIC_ORDER_DEFAULT, 'pursuit', set.pursuit);
		this._changeSelectionOrders(TACTIC_ORDER_DEFAULT, 'tolerance', set.tolerance);
		this._changeSelectionOrders(TACTIC_ORDER_DEFAULT, 'independance', set.independance);
		
		game.rebuildSelectionInfo(true);
	},
		
	_changeSelectionOrders: function(order, type, val)
	{
		var i, uid;
		
		for (i in game.selected_objects)
		{
			uid = game.selected_objects[i];
			if (game.objects[uid].is_building) {
				continue;
			}
			if (order != TACTIC_ORDER_DEFAULT)
			{
				if (game.selected_info.tactic_info.order == order)
					game.objects[uid].tactic.order = TACTIC_ORDER_DEFAULT;
				else
					game.objects[uid].tactic.order = order;
			}
			else
			{
				game.objects[uid].tactic[type] = val;
				if (game.objects[uid].tactic.order != TACTIC_ORDER_DEFAULT)
					game.objects[uid].tactic.order = TACTIC_ORDER_DEFAULT;
			}
			
			game.objects[uid].triggerEvent('tactic_changed');
		}
	},
		
	stopButton: function()
	{
		//Cancel any order on selected_objects
		for (var i in game.selected_objects)
			game.objects[game.selected_objects[i]].orderStop();
			
		//Cancel any actions
		game.cleanActionState();
	},
	
	setHandlers: function()
	{
		//Interface stop button
		$('#top_button_stop').on('mousedown touchstart', function(){
			$(this).addClass('active');
		});
		$('#top_button_stop').on('mouseup touchend touchcancel', function(){
			$(this).removeClass('active');
		});
		$('#top_button_stop').click(function(){
			InterfaceGUI.stopButton();
		});
		//Interface sell building button
		$('#top_button_sell').click(function(){
			game.toggleActionState(ACTION_STATE_SELL);
		});
		//Interface power building button
		$('#top_button_power').click(function(){
			game.toggleActionState(ACTION_STATE_POWER);
		});
		$('#top_button_repair').click(function(){
			game.toggleActionState(ACTION_STATE_REPAIR);
		});
		$('#top_button_attack').click(function(){
			game.toggleActionState(ACTION_STATE_ATTACK);
		});

		$('.tab').click(function(){
			var $this = $(this), panel_id = $this.attr('data-panel');

			$('.tab').removeClass('active');
			$this.addClass('active');

			if (panel_id)
			{
				$('.panel').addClass('hidden');
				$('#'+panel_id).removeClass('hidden');
				InterfaceGUI.tabChanged(panel_id);
			}
		});

		$('.unit-image').click(function(){
			var cellid = $(this).parent('div').attr('data-cell');
			InterfaceConstructManager.cellClick(cellid, 'left');
		});
		$('.unit-image').bind('contextmenu', function(ev){
			var cellid = $(this).parent('div').attr('data-cell');
			InterfaceConstructManager.cellClick(cellid, 'right', ev.shiftKey);
			return false;
		});
		$('.unit-image').mouseover(function(event){
			var cellid = $(this).parent('div').attr('data-cell');

			InterfaceConstructManager.cellPopupPrepere(cellid);

			// 2026-12-07 (z, D21): anchor the popup to the SIDEBAR geometry
			// instead of the 2013 magic number (left -= 392 assumed a
			// 640px page where the panel sat at x=448+16). The popup canvas
			// draws its content right-aligned, so parking its right edge
			// just left of the sidebar works at any window size.
			var position = MousePointer.getEventElementOffset(event, this)
			position.left = VIEWPORT_SIZE_X - RIGHT_FRAME_X - $('#cell_popup').width() - 6;
			$('#cell_popup').css(position);
			$('#cell_popup').show();
		});

		// 2026-12-06 (z, D16): jQuery splits event names on WHITESPACE — the
		// old 'mouseout, pointerout' bound a literal event called
		// "mouseout," which never fires, so popups never hid.
		$('.unit-image').on('mouseout pointerout', function(e){
			$('#cell_popup').hide();
		});

		$('#upgrade_button').click(function(){
			game.buildingUpgrade();
		});
		$('#upgrade_button').on('mouseover pointerover',function(event){
			if ($(this).hasClass('disable'))
				return;

			InterfaceConstructManager.upgradePopupPrepere();

			// 2026-12-07 (z, D21): same sidebar-geometry anchor as above
			// (was left -= 398).
			var position = MousePointer.getEventElementOffset(event, this)
			position.left = VIEWPORT_SIZE_X - RIGHT_FRAME_X - $('#cell_popup').width() - 6;
			$('#cell_popup').css(position);
			$('#cell_popup').show();
		});
		$('#upgrade_button').on('mouseout pointerout', function(){
			$('#cell_popup').hide();
		});

		$('#mouseview').bind('contextmenu', function(event){
			event.preventDefault();
			game.onClick('right');
			return false;
		});
		
		$('#mouseview').bind('dblclick', function(event){
			if (event.button == 0 || 
				(event.touches && event.touches.length <= 1)
			) {
				// TODO implement all same units select 
				console.warn('TODO implement all same units select')
			}
		});

		$('#mouseview').on('mousedown touchstart', function(event){
			if (event.button == 0 || 
				(event.touches && event.touches.length <= 1)
			) {
				MousePointer.getEventPosition(event, this)
				MousePointer.setPosition(event);
				MousePointer.selectionStart();
			}
		});
		$('#mouseview').on('mouseup touchend', function(event){
			if (event.button == 0 ||
				(event.touches && event.touches.length <= 1)
			) {
				MousePointer.getEventPosition(event, this)
				// 2026-12-07 (D22): full modifier set through to selection
				MousePointer.selectionStop({ shift: event.shiftKey, alt: event.altKey, ctrl: event.ctrlKey });
			}
		});
		$('#mouseview').on('mouseout pointerleave pointerout touchcancel', function(){
			MousePointer.show_cursor = false;
		});
		$('#mouseview').on('mousemove touchmove', function(event){

			// Ignore multi touch
			if (event.touches && event.touches.length > 1) {
				return;
			}

			if (MousePointer.is_selection) {
				event.preventDefault()
			}

			MousePointer.getEventPosition(event, this)
			MousePointer.setPosition(event);
		});

		$('#cm_page_up').click(function(){
			InterfaceConstructManager.pageUp();
		});
		
		$('#cm_page_down').click(function(){
			InterfaceConstructManager.pageDown();
		});
		
		var applyScroll = function(event) {
			MousePointer.getEventPosition(event, this)
			var $this = $(this), proc = parseInt(event.offsetX / $this.width() * 100);
			$this.children().css('width', proc + '%');
			game.changeGameParam($this.attr('data-param'), proc);
		};
		// 2026-12-06 (z, D18): drag works now, not just click — the original
		// bound only mousedown, so holding and sliding did nothing until you
		// happened to land on the right spot.
		$('.scroll-box').on('mousedown touchstart', applyScroll);
		$('.scroll-box').on('mousemove touchmove', function(event) {
			if (event.type === 'mousemove' && event.buttons !== 1)
				return;
			applyScroll.call(this, event);
		});

		// 2026-12-06 (z, D18): show the real values — since 2013 the sliders
		// rendered 100% full regardless of the actual volume/speed (the
		// "TODO set initial values" comment lived here for a decade). Read
		// the CONFIG defaults, not live state: setHandlers runs before any
		// level resources exist.
		$('.scroll-box').each(function(){
			var proc = 0;
			switch ($(this).attr('data-param')) {
				case 'sound_volume':  proc = Math.round(GAMECONFIG.defaultSoundVolume * 100); break;
				case 'music_volume':  proc = Math.round(GAMECONFIG.defaultMusicVolume * 100); break;
				case 'game_speed':    proc = Math.round(RUNS_PER_SECOND);   break;
				case 'panning_speed': proc = Math.round(ANIMATION_SPEED);   break;
			}
			$(this).children('.scale').css('width', Math.max(0, Math.min(100, proc)) + '%');
		});
		
		//Order tab handlers
		$('#order_options .dk-order-chk').click(function(){
			var $this = $(this), type = $this.attr('data-type'), val = parseInt($this.attr('data-value'));
			InterfaceGUI.ordersChange(TACTIC_ORDER_DEFAULT, type, val);
		});
		$('#order_predefined_guard').click(function(){
			InterfaceGUI.orderChangePredefinedSet({pursuit: TACTIC_LOW, tolerance: TACTIC_HIGH, independance: TACTIC_HIGH});
		});
		$('#order_predefined_pursue').click(function(){
			InterfaceGUI.orderChangePredefinedSet({pursuit: TACTIC_HIGH, tolerance: TACTIC_HIGH, independance: TACTIC_LOW});
		});
		$('#order_predefined_default').click(function(){
			InterfaceGUI.orderChangePredefinedSet({
				pursuit: game.players[PLAYER_HUMAN].default_tactic.pursuit, 
				tolerance: game.players[PLAYER_HUMAN].default_tactic.tolerance, 
				independance: game.players[PLAYER_HUMAN].default_tactic.independance
			});
		});
		$('#order_scout_btn').click(function(){
			InterfaceGUI.ordersChange(TACTIC_ORDER_SCOUT, 0, 0);
		});
		$('#order_harasst_btn').click(function(){
			InterfaceGUI.ordersChange(TACTIC_ORDER_HARASS, 0, 0);
		});
		$('#order_snd_btn').click(function(){
			InterfaceGUI.ordersChange(TACTIC_ORDER_SND, 0, 0);
		});
		$('#order_set_default').click(InterfaceGUI.changeDefaultTactic);

		$('#menu_pause').click(function(){
			game.togglePause();
		});

		$('#menu_pause_music').click(function(){
			InterfaceMusicPlayer.toggle();
		})

		$('#menu_fullscreen').click(function(){
			InterfaceGUI.toggleFullScreen();
		});
		$('#menu_restart').click(function(){
			game.restart();
		});

		$('#menu_quit').click(function(){
			// 2026-12-06 (z, D16): relative — the absolute path only worked
			// when the game lived at a server root (breaks Bothy mounts).
			location.href = 'menu.html'
		});

		// 2026-11-27 (z): in-game Field Manual access
		if ($('#menu_manual').length) $('#menu_manual').click(function(){
			window.open('tutorial.html', '_blank');
		});

		$(document).keydown(function(event) {
			// 2026-12-06 (z, D18): a cheat window is open (js/cheats.js) —
			// letters and digits belong to the code buffer ("darkpower" would
			// otherwise toggle attack mode on the 'a' and pause on the 'p').
			// ESC/arrows still pass. The window self-expires (12 s).
			if (typeof CHEATS !== 'undefined' && CHEATS.swallowUntil > Date.now())
			{
				var k = event.which;
				if ((k >= 48 && k <= 57) || (k >= 65 && k <= 90))
					return;
			}

			var prevent = true;
			switch (event.which)
			{
				case 27: //Escape
					InterfaceGUI.stopButton();
					break;
				
				case 37: //Left
					game.viewport_move_x = -1;
					break;
				case 39: //Right
					game.viewport_move_x = 1;
					break;
				case 38: //Up
					game.viewport_move_y = -1;
					break;
				case 40: //Down
					game.viewport_move_y = 1;
					break;
				case 48: //0
				case 49: //1
				case 50: //2
				case 51: //3
				case 52: //4
				case 53: //5
				case 54: //6
				case 55: //7
				case 56: //8
				case 57: //9
					if (event.ctrlKey)
						game.createTacticalGroup(event.which - 48);
					else if (event.shiftKey)
					{
						// 2026-12-07 (z, D22): the original's shift+group#
						// selects the group and jumps the view to its first
						// unit (last-minute goodies doc).
						game.selectTacticalGroup(event.which - 48);
						if (game.selected_objects.length > 0)
						{
							var gu = game.objects[game.selected_objects[0]];
							if (gu && gu.getCell)
							{
								var guc = gu.getCell();
								game.moveViewport(
									guc.x - (VIEWPORT_SIZE_X - RIGHT_FRAME_X) / 2 / CELL_SIZE,
									guc.y - (VIEWPORT_SIZE_Y - TOP_BAR_Y) / 2 / CELL_SIZE, false);
							}
						}
					}
					else
						game.selectTacticalGroup(event.which - 48);
					break;

				case 65: //a - attack
					game.toggleActionState(ACTION_STATE_ATTACK);
					break;
				// 2026-12-08 (z, D23 follow-up): B arms the bolt. The original
				// manual documents power up/down as button-only (p.42, keyboard
				// list pp.55-57 has no entry) — this is a port addition, same
				// family as U/V. D/F/I/X stay reserved for the original's
				// decoy/formation/special/scatter keys.
				case 66: //b - power up/down mode (the bolt button's key)
					game.toggleActionState(ACTION_STATE_POWER);
					break;
				case 77: //m - attack
					InterfaceMusicPlayer.toggle();
					break;
				case 80: //p - pause/unpause game
					game.togglePause();
					break;
				case 83: //s - stop selected units
					InterfaceGUI.stopButton();
					break;

				// 2026-12-06 (z): manual keyboard commands (pp. 55-57) that the
				// port never had. H/N/E/R were free in this port's map.
				case 72: //h - centre the view on your HQ
					for (var hq_i in game.objects)
					{
						var hq = game.objects[hq_i];
						if (hq && hq.is_building && hq.player == PLAYER_HUMAN &&
						    hq._proto.obj_name.indexOf('Headquarter') === 0)
						{
							var hqc = hq.getCell();
							game.moveViewport(
								hqc.x - (VIEWPORT_SIZE_X - RIGHT_FRAME_X) / 2 / CELL_SIZE,
								hqc.y - (VIEWPORT_SIZE_Y - TOP_BAR_Y) / 2 / CELL_SIZE, false);
							break;
						}
					}
					break;

				case 78: //n - select next unit; alt = step through the CURRENT
				         //selection's type (original alt-N)
					var next_units = [];
					var want_proto = (event.altKey && game.selected_objects.length > 0 && game.objects[game.selected_objects[0]]) ? game.objects[game.selected_objects[0]]._proto : null;
					for (var nu_i in game.objects)
					{
						var nu = game.objects[nu_i];
						if (nu && !nu.is_building && !nu.is_effect && nu.player == PLAYER_HUMAN && nu.canBeSelected() && nu.health > 0)
							if (!want_proto || nu._proto === want_proto)
								next_units.push(nu);
					}
					if (next_units.length)
					{
						InterfaceGUI._next_unit_idx = ((InterfaceGUI._next_unit_idx || 0) + 1) % next_units.length;
						var nu_pick = next_units[InterfaceGUI._next_unit_idx];
						game._deselectUnits();
						nu_pick.select(true, true);
						game.selected_objects.push(nu_pick.uid);
						game.rebuildSelectionInfo();
						var nuc = nu_pick.getCell();
						game.moveViewport(
							nuc.x - (VIEWPORT_SIZE_X - RIGHT_FRAME_X) / 2 / CELL_SIZE,
							nuc.y - (VIEWPORT_SIZE_Y - TOP_BAR_Y) / 2 / CELL_SIZE, false);
					}
					break;

				case 69: //e - select all your units on screen; ctrl = entire
				         //map; alt = only the first selected unit's type
				         //(original modifier combos)
					var e_type = (event.altKey && game.selected_objects.length > 0 && game.objects[game.selected_objects[0]]) ? game.objects[game.selected_objects[0]]._proto : null;
					if (event.ctrlKey)
						game.selectAllUnits(e_type);
					else
						game.regionSelect(1, 1, CurrentLevel.size.x - 2, CurrentLevel.size.y - 2, { alt: event.altKey });
					break;

				case 82: //r - send damaged selected units to repair/heal
					for (var rp_i in game.selected_objects)
					{
						var rp = game.objects[game.selected_objects[rp_i]];
						if (!rp || rp.is_building || rp.is_effect || rp.player != PLAYER_HUMAN)
							continue;
						if (rp.health >= rp._proto.health_max)
							continue;
						var rpc = rp.getCell();
						if (rp.isHuman())
						{
							var hosp = game.findNearestInstance(FieldHospitalBuilding, rp.player, rpc.x, rpc.y);
							if (hosp)
								rp.orderHeal(hosp, (rp_i == 0));
						}
						else
						{
							var stn = game.findNearestInstance(RepairStationBuilding, rp.player, rpc.x, rpc.y);
							if (stn)
								rp.orderFix(stn, (rp_i == 0));
						}
					}
					break;

				case 85: //u - upgrade the selected building (speed-freak key,
				         //original goodies doc)
					if (game.selected_info.is_building)
						game.buildingUpgrade();
					break;

				case 86: //v - version string (original kept it in)
					console.info('Dark Reign HTML5 — revival fork, HEAD ' + '2026-12-07 (D22), lane z/zcode-desktop');
					break;

				// 2026-12-07 (z, D22): keypad map bookmarks — ctrl-# saves the
				// view, shift-# recalls it (original last-minute goodies).
				case 96: case 97: case 98: case 99: case 100:
				case 101: case 102: case 103: case 104: case 105:
					var bm_i = event.which - 96;
					game.map_bookmarks = game.map_bookmarks || {};
					if (event.ctrlKey)
					{
						game.map_bookmarks[bm_i] = { x: game.viewport_x, y: game.viewport_y };
						console.info('map bookmark ' + bm_i + ' saved');
					}
					else if (event.shiftKey && game.map_bookmarks[bm_i])
					{
						game.moveViewport(
							game.map_bookmarks[bm_i].x / CELL_SIZE,
							game.map_bookmarks[bm_i].y / CELL_SIZE, false);
					}
					break;

				case 81: //ctrl-shift-q - straight back to the menu (original
				         //ctrl-shift-Q = exit to OS)
					if (event.ctrlKey && event.shiftKey)
						location.href = 'menu.html';
					else
						prevent = false;
					break;

				default:
					prevent = false;
			}
			if (prevent)
				event.preventDefault();
		});

		$(document).keyup(function(event) {
			var prevent = true;
			switch (event.which)
			{
				case 37: //Left
				case 39: //Right
					game.viewport_move_x = 0;
					break;
				case 38: //Up
				case 40: //Down
					game.viewport_move_y = 0;
					break;
				default:
					prevent = false;
			}
			if (prevent)
				event.preventDefault();
		});
	}
};