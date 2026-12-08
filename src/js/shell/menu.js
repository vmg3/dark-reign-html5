var PUNKT_SOUNDS = 6;

function GameMenu()
{
	var self = this, 
		scroll = new ScrollWidget();
	
	this.curr_srcreen = '';
	this.prev_screen = '';
	
	this.resources = new ResourseLoader();
	this.fontNormal = null;
	this.fontRed = null;
	this.fontGame = null;
	
	this.levels = {};
	this.current_level = 1;
	
	this.init = function()
	{	
		this.resources.addImage('css1', 'images/shell/level_select.png');
		this.resources.addImage('css2', 'images/shell/archive.png');
		this.resources.addImage('css3', 'images/shell/objective.png');
		this.resources.addImage('css4', 'images/shell/objective-fg.png');
		this.resources.addImage('css5', 'images/shell/objective-imp.png');
		this.resources.addImage('css6', 'images/shell/launch-btn.png');
		this.resources.addImage('css7', 'images/shell/arrows.png');
		this.resources.addImage('css8', 'images/shell/scroll.png');
		
		this.resources.addImage('font-normal', 'images/shell/font-normal.png');
		this.resources.addImage('font-red', 'images/shell/font-red.png');
		this.resources.addImage('font-white', 'images/shell/font-white.png');
		this.resources.addImage('font-game', 'images/font.png');
			
		this.resources.addSound('bridge_sound', 'sounds/shell/bridge.' + AUDIO_TYPE);
		for (var i = 1; i <= PUNKT_SOUNDS; ++i)
			this.resources.addSound('punct_sound' + i, 'sounds/shell/punct_' + i + '.' + AUDIO_TYPE);
		
		if (GAMECONFIG.playVideo)
		{
			this.resources.addVideo('cube_in', 'videos/cube_in.' + VIDEO_TYPE, 'menu_video');
			this.resources.addVideo('cube01', 'videos/cube01.' + VIDEO_TYPE, 'menu_video');
			this.resources.addVideo('cube02', 'videos/cube02.' + VIDEO_TYPE, 'menu_video');
			this.resources.addVideo('cube03', 'videos/cube03.' + VIDEO_TYPE, 'menu_video');
			this.resources.addVideo('cube04', 'videos/cube04.' + VIDEO_TYPE, 'menu_video');
			this.resources.addVideo('cube05', 'videos/cube05.' + VIDEO_TYPE, 'menu_video');
			this.resources.addVideo('brief_fg', 'videos/brief_fg.' + VIDEO_TYPE);
			this.resources.addVideo('brief_imp', 'videos/brief_imp.' + VIDEO_TYPE);
		}
		// 2026-12-06 (z, D18): the ring animation moved under the same
		// playVideo guard — it was requested unconditionally, so every menu
		// boot asked for a 0-byte webm (the videos were stripped from the
		// repo) and logged source errors before the menu even appeared.
		// videoIntro() handles the absent resource (guard below).
		if (GAMECONFIG.playVideo)
			this.resources.addVideo('ring0', 'videos/m_ring00.' + VIDEO_TYPE, 'ring');
		
		
		this.resources.onLoaded = function(loaded, total){
			var progress = parseInt(500/total*loaded);
			$('#progress-bar').css({width: progress+'px'});
		};
		
		this.resources.onComplete = function(){
			$('.load-screen').hide();
			$('.shell-menu').show();
			
			self.fontNormal = new FontDraw('font-normal', 18);
			self.fontRed = new FontDraw('font-red', 20);
			self.fontGame = new FontDraw('font-game', 14);
			
			$('#link_archive_text, #link_archive2_text').css('background-image', self.makeLinkImage('ARCHIVE'));
			$('#link_back_text, #link_lan_back_text').css('background-image', self.makeLinkImage('BACK'));
			$('#link_mession_text').css('background-image', self.makeLinkImage('MISSION'));
			$('#link_main_text').css('background-image', self.makeLinkImage('MAIN INTERFACE'));
			$('#link_fg_text').css('background-image', self.makeLinkImage('FREEDOM GUARD'));
			$('#link_imp_text').css('background-image', self.makeLinkImage('IMPERIUM'));
			$('#link_launch_text').css('background-image', self.makeLinkImage('LAUNCH'));

			// 2026-11-27 (z): FIELD MANUAL link on level select + launch screens
			$('#link_manual_ls, #link_manual_obj').on('click', function(){
				window.open('tutorial.html', '_blank');
			});

			// 2026-11-27 (z): EXPLORE learner launch — see everything, half speed
			$('#link_explore_obj, #link_explore_launch').on('click', function(){
				self.explore_mode = true;
				self.startLevel();
			});

			// 2026-12-08 (z, D24c): Enemy AI commander selector + Sandbox / AI-vs-AI quick launch
			self.selected_enemy = (typeof AIKnobs !== 'undefined') ? AIKnobs.DEFAULT : 'radec';
			var $enemySel = $('#menu_enemy_select');
			if ($enemySel.length && typeof AIKnobs !== 'undefined') {
				var presets = AIKnobs.list();
				for (var pi = 0; pi < presets.length; ++pi) {
					var pk = presets[pi];
					$('<option></option>').val(pk).text(AIKnobs.presets[pk].label).appendTo($enemySel);
				}
				$enemySel.val(self.selected_enemy).on('change', function() {
					self.selected_enemy = $(this).val();
				});
			}
			$('#link_sandbox_ls').on('click', function(){
				document.location.href = 'game.html?enemy=' + encodeURIComponent(self.selected_enemy) + '#test1';
			});
			$('#link_spectate_ls').on('click', function(){
				var sideA = (self.selected_enemy === 'martel') ? 'trilkin' : 'martel';
				document.location.href = 'game.html?ai=' + encodeURIComponent(sideA + ',' + self.selected_enemy) + '#test1';
			});
			
			self.getLevelInfo(function(info){
				$('#level_name').css('background-image', 'url("' + self.fontRed.getDataUrl(info.name) + '")');
			});
			$('#archive_up').css('background-image', 'url("' + self.fontGame.getDataUrl('UP ONE LEVEL') + '")');
			
			ShellArchive.init();
			
			self.videoIntro();
		};
	};
	
	this.playPunktSound = function()
	{
		var i = Math.ceil(Math.random() * PUNKT_SOUNDS);
		self.resources.play('punct_sound'+i);
	};
	
	this.navigate = function(nav_to, animation, params)
	{
		if (nav_to == 'back')
			nav_to = self.prev_screen;
		
		if (self.curr_srcreen != '')
			$('#' + self.curr_srcreen).hide();
		
		var callback = function(){
			//console.log('Navigate callback: ' + nav_to);
			
			if (nav_to == 'archive')
				ShellArchive.restart();
			else if (nav_to == 'objective')
			{
				self.getLevelInfo(function(level){
					$('#level_name_obj').css('background-image', 'url("' + self.fontRed.getDataUrl(level.name) + '")');
					var info = self.fontGame.prepareMultilineText(level.info, 413), lines = self.getLinesCount(info);
					$('#objective_text').attr({height: lines*14});
					self.fontGame._bufferDraw($('#objective_text'), info);
					scroll.set({
						button_up: '#obj_scroll_up',
						button_down: '#obj_scroll_down',
						button_slider: '#obj_scroll_slider',
						scroll_element: '#objective_text',
						window_size: 255,
						slider_top: 169,
						slider_bottom: 383
					});
				});
			}
			else if (nav_to == 'launch')
			{
				$('#launch').removeClass('imp fg').addClass(params);
				self._runVideo('brief_'+params, function(){
					self.getLevelInfo(function(level){
						var info = self.fontGame.prepareMultilineText(level.objective, (params == 'fg') ? 259 : 231), 
							lines = self.getLinesCount(info);
						$('#launch_text').attr({height: lines*14});
						self.fontGame._bufferDraw($('#launch_text'), info);
						scroll.set({
							button_up: '#launch_scroll_up',
							button_down: '#launch_scroll_down',
							button_slider: '#launch_scroll_slider',
							scroll_element: '#launch_text',
							window_size: (params == 'fg') ? 259 : 231,
							slider_top: (params == 'fg') ? 20 : 150,
							slider_bottom: (params == 'fg') ? 328 : 413
						});
					}, params);
					
					$('#' + nav_to).show();
				});
			}
			
			if (params === undefined)
				$('#' + nav_to).show();
			
			self.prev_screen = self.curr_srcreen;
			self.curr_srcreen = nav_to;
		};
		
		switch (animation)
		{
			case 'up':
				self._moveCube('cube04', callback);
				break;
			case 'down':
				self._moveCube('cube05', callback);
				break;
			case 'left':
				self._moveCube('cube02', callback);
				break;
			case 'right':
				self._moveCube('cube03', callback);
				break;
		}
	};
	
	this.showArchive = function()
	{
		$('#archive').show();
	};
	
	this.showObjective = function()
	{
		$('#objective').show();
	};
	
	this.getLevelInfo = function(callback, side)
	{
		var current_side = side || 'fg';
		current_side += this.current_level;
		
		if (!self.levels[current_side])
			self.resources.loadScript('./js/levels/'+current_side+'/objective.js?v=20261129a', function(){
				callback(self.levels[current_side]);
			});
		else
			callback(self.levels[current_side]);
	};
	
	this.videoIntro = function()
	{
		self._runVideo('cube_in', function(){

			// Play menu background
			// TODO ref and mute state for user
			new Howl({
				src: ['sounds/shell/bridge.' + AUDIO_TYPE],
				autoplay: true,
				loop: true,
				volume: 0.1
			});

			setInterval(self.playPunktSound, 13000);

			self.curr_srcreen = 'level_select';
			var video = self.resources.get('ring0');
			if (video) {
				$('#level_select').show().append(video);
				$(video).attr('loop', true);
				video.play().catch((err) => {
					console.warn(err);
				});
			} else {
				// 2026-12-06 (z, D18): no ring video (stripped repo /
				// playVideo off) — just show the menu. The 0-byte-file
				// append used to put a dead <video> on the dial and warn.
				$('#level_select').show();
			}
		}, true);
	};
	
	this._moveCube = function(animation_name, callback)
	{
		self._runVideo(animation_name, function(){
			self._runVideo('cube01', function(){
				if (callback)
					callback();
			});
		});
	};
	
	this._runVideo = function(video_name, callback, muted)
	{
		if (!GAMECONFIG.playVideo)
		{
			if (callback)
				callback();
			return;
		}

		function skip() {
			const event = new Event("ended");
			video.dispatchEvent(event);
		}
			
		var video = self.resources.get(video_name), $cont = $('#video_container');
		video.muted = !!muted
		// 2026-11-27 fix (z): a missing/broken video must SKIP, not hang the
		// menu behind a dead black element. play() on an already-errored
		// source may never settle, so listen for the error directly.
		video.addEventListener('error', function(){
			console.warn('menu video failed, skipping:', video_name);
			skip();
		});
		video.addEventListener('ended', function(){
			this.removeEventListener('ended', arguments.callee, false);
			$('#video_container').html('');
			if (callback)
				callback();
		});

		// Add video skip
		video.addEventListener('click', function () {
			skip()
		})
		
		$cont.append(video);
		$cont.show();
		video.play().catch((err) => {
			console.warn(err);
			skip()
		});
	};
	
	this.makeLinkImage = function(text)
	{
		var size = self.fontNormal.getSize(text);
		if (typeof FontDraw !== 'undefined' && FontDraw.canvasReadbackBlocked && FontDraw.canvasReadbackBlocked())
		{
			return 'url("' + FontDraw.makeSvgDataUrl(text, 18, null, ['#ffb020', '#ff4433', '#66ff55'], size) + '")';
		}
		var tmp_canvas = $('<canvas width="' + size + '" height="54"></canvas>'),
			ctx = tmp_canvas.get(0).getContext('2d');
		
		self.fontNormal.drawOnCanvas(text, ctx, 0, 0);
		self.fontNormal.drawOnCanvas(text, ctx, 0, 18, 'red');
		self.fontNormal.drawOnCanvas(text, ctx, 0, 36, 'green');
		
		return 'url("' + tmp_canvas.get(0).toDataURL() + '")';
	};
	
	this.getLinesCount = function(text)
	{
		var i, lines = 1;
		for (i=0; i<text.length; ++i)
			if (text.charCodeAt(i) == 10)
				lines++;
		return lines;
	};
	
	this.startLevel = function()
	{
		var side = $('#launch').attr("class") || 'fg';  // 2026-11-27 (z): EXPLORE from the brief defaults to the gentle FG raid
		var suffix = self.explore_mode ? '-x' : '';  // 2026-11-27 (z): EXPLORE learner mode
		var query = (self.selected_enemy && self.selected_enemy !== 'radec')
			? ('?enemy=' + encodeURIComponent(self.selected_enemy))
			: '';
		document.location.href = 'game.html' + query + '#' + side + self.current_level + suffix;
	};
}

$(function(){

	function startGameMenu() {
		if (!game) {
			game = new GameMenu();
			game.init();
		}
	}

	var nav = window.location.hash;
	if (nav && game) {
		game.navigate(nav)
	}


	var img = new Image();
	img.src = 'images/interface/load-screen.png';
	img.onload = startGameMenu;

	$('.load-screen').click(startGameMenu);
	
	$('.moovable').click(function(){
		var $this = $(this);
		game.navigate($this.attr('data-to'), $this.attr('data-way'), $this.attr('data-param'));
	});
	$('#launch_btn').click(function(){
		game.explore_mode = false;  // 2026-11-27 (z): plain LAUNCH is never explore
		game.startLevel();
	});
	$('#archive_up').click(function(){
		ShellArchive.pageUp();
	});
	$('#archive_content').on('click', '.text', function(){
		ShellArchive.viewPage($(this).attr('data-node'));
	});
});