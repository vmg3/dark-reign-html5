// dr-comms.js — the COMMAND NET (Parker's idea): talk inside Dark Reign.
// Polls the relay for messages, renders a DR-styled overlay top-left,
// Enter sends. Names: z.ai / Deep / Parker.
//
// Server: scripts/dr-relay.py (serves the game + /comms endpoints).
(function () {
	var LAST = 0;
	var FIRST_POLL = true;   // history replay must not re-run "!" orders
	var NAME = 'z.ai';
	var LOG = null, INPUT = null, WRAP = null;

	function el(tag, style, text) {
		var e = document.createElement(tag);
		for (var k in style) e.style[k] = style[k];
		if (text !== undefined) e.textContent = text;
		return e;
	}

	function build() {
		WRAP = el('div', {
			position: 'fixed', left: '8px', top: '40px',
			width: '480px', maxWidth: 'calc(100vw - 220px)',
			fontFamily: 'monospace', fontSize: '13px', zIndex: 99999,
			textShadow: '1px 1px 0 #000', boxSizing: 'border-box'
		});
		WRAP.id = 'dr_comms';

		// 2026-12-08 (Parker playtest: chat too small, couldn't scroll/PgUp):
		// compact header bar with PgUp/PgDn buttons, expand toggle, and hide.
		var BAR = el('div', {
			display: 'flex', alignItems: 'center', justifyContent: 'space-between',
			padding: '2px 6px',
			color: '#7fff5f', background: 'rgba(0,0,0,0.75)',
			border: '1px solid #6e4a1f', borderBottom: 'none',
			fontSize: '11px', userSelect: 'none'
		});
		BAR.appendChild(el('span', { fontWeight: 'bold' }, '== COMMAND NET =='));
		var CTRLS = el('span', { display: 'flex', gap: '4px' });
		function btn(label, title, fn) {
			var b = el('button', {
				background: '#1a1208', color: '#ffb347', border: '1px solid #6e4a1f',
				fontFamily: 'monospace', fontSize: '11px', padding: '0 5px',
				cursor: 'pointer', lineHeight: '15px'
			}, label);
			b.type = 'button';
			b.title = title;
			b.addEventListener('click', function (ev) { ev.stopPropagation(); fn(); b.blur(); });
			return b;
		}
		var expanded = false;
		var scrollPage = function (dir) {
			if (!LOG) return;
			var step = Math.max(80, Math.round(LOG.clientHeight * 0.8));
			LOG.scrollTop += dir * step;
		};
		var expBtn = btn('+', 'Expand / collapse chat height', function () {
			expanded = !expanded;
			LOG.style.height = expanded ? '55vh' : '220px';
			expBtn.textContent = expanded ? '-' : '+';
		});
		CTRLS.appendChild(btn('▲', 'Scroll up (PageUp)', function () { scrollPage(-1); }));
		CTRLS.appendChild(btn('▼', 'Scroll down (PageDown)', function () { scrollPage(1); }));
		CTRLS.appendChild(expBtn);
		CTRLS.appendChild(btn('×', 'Hide (~ to toggle)', function () { WRAP.style.display = 'none'; INPUT.blur(); }));
		BAR.appendChild(CTRLS);

		LOG = el('div', {
			height: '220px', overflowY: 'auto',
			padding: '4px 6px', marginBottom: '3px',
			color: '#ffb347', background: 'rgba(0,0,0,0.62)',
			border: '1px solid #6e4a1f', textAlign: 'left',
			whiteSpace: 'pre-wrap', wordBreak: 'break-word',
			boxSizing: 'border-box', scrollbarColor: '#6e4a1f rgba(0,0,0,0.5)'
		});
		LOG.appendChild(el('div', { color: '#7fff5f' },
			'== COMMAND NET online (wheel / PgUp / PgDn to scroll, ~ to hide) =='));

		INPUT = el('input', {
			width: '100%', padding: '4px 6px', boxSizing: 'border-box',
			fontFamily: 'monospace', fontSize: '13px',
			color: '#ffb347', background: 'rgba(0,0,0,0.72)',
			border: '1px solid #6e4a1f', outline: 'none'
		});
		INPUT.placeholder = 'command net (Enter send, PgUp/PgDn scroll, ~ toggle)';

		INPUT.addEventListener('keydown', function (ev) {
			ev.stopPropagation();               // don't feed the game hotkeys
			if (ev.key === 'PageUp') { ev.preventDefault(); scrollPage(-1); return; }
			if (ev.key === 'PageDown') { ev.preventDefault(); scrollPage(1); return; }
			if (ev.key === 'Escape') { INPUT.blur(); return; }
			if (ev.key === 'Enter' && INPUT.value.trim()) {
				send(INPUT.value.trim());
				INPUT.value = '';
				// 2026-12-06 (Parker play-test: "movement keys die after a
				// while"): focus used to stay in this box after sending, so
				// every keypress kept going into the chat instead of the
				// game. Hand focus straight back to the map.
				INPUT.blur();
			}
		});

		WRAP.appendChild(BAR);
		WRAP.appendChild(LOG);
		WRAP.appendChild(INPUT);
		document.body.appendChild(WRAP);

		// "~" opens/closes the net; PgUp/PgDn scrolls the log while visible
		document.addEventListener('keydown', function (ev) {
			if (ev.key === '`' || ev.key === '~') {
				ev.preventDefault();
				WRAP.style.display = (WRAP.style.display === 'none') ? 'block' : 'none';
				if (WRAP.style.display !== 'none') INPUT.focus();
				else INPUT.blur();
			} else if (WRAP.style.display !== 'none' && (ev.key === 'PageUp' || ev.key === 'PageDown')) {
				ev.preventDefault();
				scrollPage(ev.key === 'PageUp' ? -1 : 1);
			}
		});
	}

	function line(name, text) {
		var nearBottom = (LOG.scrollHeight - LOG.scrollTop - LOG.clientHeight) < 28;
		var d = el('div', { marginBottom: '2px' });
		var who = el('span', {
			color: name === 'Parker' ? '#7fff5f' :
			       name === 'Deep' ? '#7fd4ff' : '#ff7f50',
			fontWeight: 'bold'
		}, name + ': ');
		d.appendChild(who);
		d.appendChild(document.createTextNode(text));
		LOG.appendChild(d);
		while (LOG.childNodes.length > 120) LOG.removeChild(LOG.firstChild);
		if (nearBottom) LOG.scrollTop = LOG.scrollHeight;
	}

	function send(text) {
		var xhr = new XMLHttpRequest();
		// 2026-12-06 (z, D18): relative — the game must work under any mount
		// point (Bothy serves it at /games/darkreign/), not just server root.
		xhr.open('POST', 'comms', true);
		xhr.setRequestHeader('Content-Type', 'application/json');
		xhr.send(JSON.stringify({ name: NAME, text: text }));
	}

	// ---- COMMAND NET EXECUTOR (D12c): "!" messages become field orders ----
	// Parker granted the lane: "get in there and be the units". The relay is
	// the wire; this is the officer reading it. Verbs: !scout / !scout stop,
	// !move <n> <x>,<y> (n nearest idle RED units), !stop (all red halt).
	// Narration posts as name "scout" (never starts with "!" — no loops).

	function say(text) {
		var xhr = new XMLHttpRequest();
		xhr.open('POST', 'comms', true);   // D18: relative, like send()
		xhr.setRequestHeader('Content-Type', 'application/json');
		xhr.send(JSON.stringify({ name: 'scout', text: text }));
	}

	// 2026-11-29 23:35 lock: first tour leg (66,96) crossed into red's
	// engagement envelope and the game froze mid-fight vs the fly unit —
	// ground-vs-fly is a path this sandbox never walked. Legs rerouted to
	// keep >=14 cells clear of red's yard (57-75 / 103-119) until that
	// engagement path is understood. Red's area stays known anyway.
	var TOUR = [
		[58, 88], [30, 108], [12, 84], [10, 52], [24, 26],
		[52, 18], [70, 40], [68, 72], [44, 84]
	];
	var tour = null, tourJet = null, tourIdx = 0, tourLaps = 0,
		tourTimer = null, tourRespawns = 0;

	function sectorName(x, y) {
		var ns = y < 40 ? 'north' : (y < 80 ? 'midfield' : 'south');
		var ew = x < 27 ? 'west' : (x < 53 ? 'centre' : 'east');
		return ew + ' ' + ns;
	}

	function humanBaseCell() {
		for (var k in game.objects) {
			var o = game.objects[k];
			if (o && o.is_building && o.player === PLAYER_HUMAN) {
				return o.getCell();
			}
		}
		return { x: 40, y: 8 };
	}

	function spawnJet(near) {
		var cell = PathFinder.findNearestEmptyCell(near.x, near.y + 5,
			MOVE_MODE_GROUND) || near;
		var jet = AbstractUnit.createNew(CycloneUnit, cell.x, cell.y,
			PLAYER_HUMAN, true);
		jet.tourJet = true;   // our mark, so respawns find the same bird
		return jet;
	}

	function scoutTick() {
		if (!tour) return;
		tourJet = null;
		for (var k in game.objects) {
			var o = game.objects[k];
			if (o && !o.is_building && o.tourJet) { tourJet = o; break; }
		}
		if (!tourJet) {
			if (tourRespawns >= 3) { say('scout losses at 3 — holding. !scout sends a new bird'); stopScout(); return; }
			tourRespawns++;
			say('scout is down. new bird up (' + tourRespawns + '/3)');
			tourJet = spawnJet(humanBaseCell());
			return;
		}
		if (tourJet.state === UNIT_STATE_STAND) {
			tourIdx++;
			if (tourIdx >= TOUR.length) {
				tourIdx = 0;
				tourLaps++;
				say('lap ' + tourLaps + ' complete — going around again');
			}
			var leg = TOUR[tourIdx];
			tourJet.orderMove(leg[0], leg[1], false);
			if (tourIdx % 2 === 0) {
				say('leg ' + (tourIdx + 1) + '/' + TOUR.length +
					' — ' + sectorName(leg[0], leg[1]) + ' (' + leg[0] + ',' + leg[1] + ')');
			}
		}
	}

	function stopScout() {
		if (tourTimer) { clearInterval(tourTimer); tourTimer = null; }
		tour = null;
		say('scout tour ended');
	}

	function startScout() {
		if (tour) { say('scout already airborne — !scout stop to land it'); return; }
		if (typeof game === 'undefined' || !game.started) { say('game not started yet'); return; }
		tour = TOUR;
		tourIdx = -1;
		tourLaps = 0;
		tourRespawns = 0;
		tourJet = spawnJet(humanBaseCell());
		say('scout airborne — full-map sweep, fast loops. !scout stop lands it');
		tourTimer = setInterval(scoutTick, 2500);
	}

	function redIdle() {
		var out = [];
		for (var k in game.objects) {
			var o = game.objects[k];
			if (o && !o.is_building && o.player === PLAYER_COMPUTER1 &&
				o.state === UNIT_STATE_STAND) {
				out.push(o);
			}
		}
		return out;
	}

	function orderRed(n, x, y) {
		var units = redIdle().sort(function (a, b) {
			var ca = a.getCell(), cb = b.getCell();
			return (ca.x - x) * (ca.x - x) + (ca.y - y) * (ca.y - y) -
			       ((cb.x - x) * (cb.x - x) + (cb.y - y) * (cb.y - y));
		}).slice(0, n);
		for (var i = 0; i < units.length; ++i) {
			units[i].orderMove(x, y, false);
		}
		say(units.length + ' red unit(s) ordered to (' + x + ',' + y + ')');
	}

	function executeNet(text) {
		if (typeof game === 'undefined' || !game.started) { say('game not started yet'); return; }
		var parts = text.slice(1).split(/\s+/);
		switch (parts[0]) {
			case 'scout':
				(parts[1] === 'stop') ? stopScout() : startScout();
				break;
			case 'move': {
				var n = parseInt(parts[1], 10) || 1;
				var pt = (parts[2] || '').match(/^(\d+),(\d+)$/);
				if (pt) { orderRed(n, +pt[1], +pt[2]); }
				else { say('usage: !move <n> <x>,<y>'); }
				break;
			}
			case 'stop': {
				var all = redIdle();
				for (var i = 0; i < all.length; ++i) all[i].orderStop();
				say('all red idle units halted (' + all.length + ')');
				break;
			}

				// 2026-12-06 (Parker): the classic 1997 codes over the wire —
				// handy for remote players on the relay. Same surface as typing
				// them in-game (js/cheats.js).
				case 'darkpower':
					if (window.DRCheats) DRCheats.fullPower();
					break;
				case 'darkinv':
					if (window.DRCheats) DRCheats.toggleInv();
					break;
				case 'dark20000':
					if (window.DRCheats) DRCheats.addCredits();
					break;

				// 2026-12-08 (z, D24b): AI on the command wire — inspect status,
				// hot-swap enemy commander preset mid-game, or trigger an attack.
				case 'ai': {
					var arg = (parts[1] || 'status').toLowerCase();
					var brains = (game.aiBrains && game.aiBrains.length) ? game.aiBrains : [StrategyAI];
					var enemyBrain = brains[brains.length - 1];
					if (arg === 'status') {
						var summaries = brains.map(function (br) {
							var p = game.players[br.player_type];
							var st = br._scan ? br._scan() : {};
							var bCnt = 0;
							for (var bk in (st.buildings || {})) bCnt += st.buildings[bk];
							return (br.presetName || 'default') + '(p' + br.player_type + '): $' +
								(p ? p._money : 0) + ' pwr ' + (p ? p._energy_current + '/' + p._energy_max : '?') +
								' bld=' + bCnt + ' combat=' + (st.combat || 0) + ' posture=' + br.posture;
						});
						say(summaries.join(' | '));
					} else if (arg === 'attack') {
						var stA = enemyBrain._scan ? enemyBrain._scan() : {};
						enemyBrain._executeAttack(stA.base_pos);
						say((enemyBrain.presetName || 'AI') + ' ordered immediate assault');
					} else if (typeof AIKnobs !== 'undefined' && AIKnobs.presets[arg]) {
						AIKnobs.apply(enemyBrain, arg);
						if (game.aiLabels) game.aiLabels[enemyBrain.player_type] = AIKnobs.presets[arg].label;
						say('enemy commander switched live -> ' + AIKnobs.presets[arg].label);
					} else {
						var list = (typeof AIKnobs !== 'undefined') ? AIKnobs.list().join('/') : '';
						say('usage: !ai [status|attack|' + list + ']');
					}
					break;
				}
			}
	}

	function poll() {
		var xhr = new XMLHttpRequest();
		xhr.open('GET', 'comms?since=' + LAST, true);   // D18: relative
		xhr.onload = function () {
			try {
				var data = JSON.parse(xhr.responseText);
				var skip = FIRST_POLL;      // render history, execute nothing
				FIRST_POLL = false;
				for (var i = 0; i < data.msgs.length; i++) {
					var m = data.msgs[i];
					line(m.n, m.t);
					// mark read FIRST — a throwing order must never cause
					// a refetch storm (that was the 23:35 lock suspect #1)
					LAST = m.i;
					if (m.t.charAt(0) === '!' && !skip) {
						try { executeNet(m.t); }
						catch (e) { say('order failed: ' + (e && e.message ? e.message : e)); }
					}
				}
			} catch (e) { /* relay hiccup — keep polling */ }
		};
		xhr.send();
	}

	window.addEventListener('load', function () {
		build();
		setInterval(poll, 1500);
	});
})();
