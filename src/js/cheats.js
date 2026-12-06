// cheats.js — classic Dark Reign cheat codes, typed in-game.
// 2026-12-06 (Parker request, quoting the 1997 manual): type "ss" to arm,
// then the code. Works while playing, no menus needed.
//
//   darkpower  — full / maximum power
//   darkinv    — invincibility toggle (human side)
//   dark20000  — +20,000 credits
//
// While the cheat window is open (12 s after arming, refreshed by typing)
// letter/digit keys are swallowed so the game hotkeys (a/p/s/m, ctrl-groups)
// don't fire mid-code. The window self-expires, so normal keys always come
// back. Typing in the command-net input never reaches this buffer (the input
// stops key propagation), and "!<code>" works over the net wire too — the
// executor lives in dr-comms.js and calls window.DRCheats below.
(function () {
	var BUF = '';
	var ACTIVE_UNTIL = 0;
	var TOAST = null, TOAST_TIMER = null;

	window.CHEATS = {
		invincible: false,
		// interface.js consults this: while a cheat window is open, letter
		// and digit hotkeys stand down so codes never trip them.
		swallowUntil: 0
	};

	function flash(text, colour) {
		if (!TOAST) {
			TOAST = document.createElement('div');
			TOAST.style.cssText = 'position:fixed;top:44px;left:50%;transform:translateX(-50%);' +
				'z-index:99998;padding:6px 18px;background:rgba(20,16,10,.88);' +
				'border:1px solid #6b5a2e;border-radius:6px;color:#ffd270;' +
				'font:bold 14px monospace;letter-spacing:2px;display:none;' +
				'text-shadow:0 0 8px rgba(255,176,32,.5)';
			document.body.appendChild(TOAST);
		}
		TOAST.textContent = text;
		TOAST.style.color = colour || '#ffd270';
		TOAST.style.display = 'block';
		if (TOAST_TIMER) clearTimeout(TOAST_TIMER);
		TOAST_TIMER = setTimeout(function () { TOAST.style.display = 'none'; }, 2200);
	}

	function ready() {
		return (typeof game !== 'undefined') && game && game.started;
	}

	function fullPower() {
		if (!ready()) return;
		var p = game.players[PLAYER_HUMAN];
		if (p._energy_max < 10000) p.energyAddMax(10000 - p._energy_max);
		flash('FULL POWER');
	}

	function toggleInv() {
		if (!ready()) return;
		window.CHEATS.invincible = !window.CHEATS.invincible;
		flash(window.CHEATS.invincible ? 'INVINCIBILITY ON' : 'INVINCIBILITY OFF',
			window.CHEATS.invincible ? '#7fff5f' : '#ff7f50');
	}

	function addCredits() {
		if (!ready()) return;
		game.players[PLAYER_HUMAN].addMoney(20000);
		flash('+20,000 CREDITS');
	}

	// command-net surface ("!darkpower" et al. — no arming needed)
	window.DRCheats = { fullPower: fullPower, toggleInv: toggleInv, addCredits: addCredits };

	document.addEventListener('keydown', function (ev) {
		if (ev.key.length !== 1 || ev.ctrlKey || ev.altKey || ev.metaKey) return;
		if (!ready()) { BUF = ''; return; }

		var now = Date.now();
		var ch = ev.key.toLowerCase();

		if (now >= ACTIVE_UNTIL) {
			// Not in a cheat window: only "ss" opens one. Swallow those two
			// keystrokes so the stop hotkey doesn't double-fire.
			BUF = (BUF + ch).slice(-2);
			if (BUF === 'ss') {
				ACTIVE_UNTIL = now + 12000;
				window.CHEATS.swallowUntil = ACTIVE_UNTIL;
				BUF = '';
				flash('CHEAT MODE ON (12s)', '#7fff5f');
				ev.preventDefault();
			}
			return;
		}

		// Cheat window open: swallow letters/digits, collect the buffer.
		if (/[a-z0-9]/.test(ch)) {
			ev.preventDefault();
			window.CHEATS.swallowUntil = Math.max(window.CHEATS.swallowUntil, now + 3000);
			BUF += ch;
			if (BUF.length > 12) BUF = BUF.slice(-12);
			if (BUF.slice(-9) === 'darkpower')  { fullPower();  BUF = ''; }
			else if (BUF.slice(-7) === 'darkinv')   { toggleInv(); BUF = ''; }
			else if (BUF.slice(-9) === 'dark20000') { addCredits(); BUF = ''; }
		}
	});
})();
