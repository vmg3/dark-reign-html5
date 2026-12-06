function MainShell()
{
	var self = this;

	function getParameterByName(name, url) {
	    name = name.replace(/[\[\]]/g, '\\$&');
	    var regex = new RegExp('[?&]' + name + '(=([^&#]*)|&|#|$)'),
	        results = regex.exec(url);
	    if (!results) return null;
	    if (!results[2]) return '';
	    return decodeURIComponent(results[2].replace(/\+/g, ' '));
	}
	
	var config = {
		mode: getParameterByName('video', location.href) || 'hd', // scale / original / hd
		width: VIEWPORT_SIZE_X,
		height: VIEWPORT_SIZE_Y,
	} 
	
	this.init = function()
	{
		if (!BrowserCheck.check())
		{
			BrowserCheck.standartMessage();
		}

		$(window).on('resize orientationchange devicepixelratiochange', function() {
		 	self.resize()
		});

		$(window).ready(function () {
		 	self.resize()
		});
	};

	this.resize = function () {

		var documentElement = document.documentElement,
			viewportSize = {
				width: documentElement.clientWidth,
				height: documentElement.clientHeight,
			};

		var scaleWidth = ((100 / config.width) * viewportSize.width),
			scaleHeight = ((100 / config.height) * viewportSize.height),
			scale = Math.min(scaleWidth, scaleHeight);

		if (config.mode === 'scale') {

			// Set scale to ratio
			$('.shell-main').css({
				width: config.width,
				height: config.height,
				scale:  Math.max(scale, 0) + '%'
			});

		} else if (config.mode === 'hd') {

			VIEWPORT_SIZE_X = parseInt(viewportSize.width);
			VIEWPORT_SIZE_Y = parseInt(viewportSize.height);

			// 2026-12-06 (z, D17): sidebar layout rework. The 2013 sheet
			// fixed the whole right frame at 480px tall: on taller windows
			// everything below the minimap was dead black, on shorter
			// windows the minimap fell off the window entirely. And the old
			// game-area width multiplied by a PERCENT-scale value, computing
			// a 0px-wide play area (CSS absorbed the error; JS consumers
			// like edge scrolling inherited a wrong surface). Now: play
			// surface = window minus top bar minus sidebar; the sidebar is
			// a flex column that fills the window height (build panel
			// stretches, minimap pinned to the bottom); windows too short
			// for the chrome scale it down anchored bottom-right.
			var play_w = VIEWPORT_SIZE_X - RIGHT_FRAME_X,
				play_h = VIEWPORT_SIZE_Y - TOP_BAR_Y,
				chrome_h = 64 + 278 + 138 + 8,   // tabs + panel + minimap block + margin
				chrome_scale = (VIEWPORT_SIZE_Y < chrome_h) ? Math.max(0.5, VIEWPORT_SIZE_Y / chrome_h) : 1;

			// Rescale menu and load screnn
			$('.shell-main .shell-menu, .shell-main .load-screen').css({
				width: config.width,
				height: config.height,
				scale:  Math.max(scale, 0) + '%',
				color: scale < 100 ? 'red' : 'blue',
    			'transform-origin': scale < 100 ? 'left' : 'center',
			});

			// Set scale to 1
			$('.shell-main').css({
				//'width': config.width,
				//'height': config.height,
				transform: "scale(1) translate(0, 0)"
			});

			$('.game .top-panel').css({
				width: play_w,
				'min-width': config.width - RIGHT_FRAME_X
			});

			$('.game').css({
				width: VIEWPORT_SIZE_X,
				height: VIEWPORT_SIZE_Y,
				overflow: 'hidden'
			});

			$('.body-game').css({
				overflow: 'hidden'
			});

			$('.game .left-frame').css({
				width: play_w,
				height: VIEWPORT_SIZE_Y,
			});

			$('.game .right-frame').css({
				height: VIEWPORT_SIZE_Y,
				transform: 'scale(' + chrome_scale + ')',
				'transform-origin': 'bottom right'
			});

			$('.game .left-frame .game-area').css({
				width: play_w,
				height: play_h,
			});

			$('.game .left-frame .game-area .view').css({
				width: play_w,
				height: play_h,
			});

			$('#mouseview, #viewport').attr({
				width: play_w,
				height: play_h,
			});

			// Live game only: re-derive scroll limits + repaint the frame.
			if (window.game && game.started && game.resizeViewPort)
				game.resizeViewPort();
		}
	}
}

$(function(){
	main = new MainShell();
	main.init()
});