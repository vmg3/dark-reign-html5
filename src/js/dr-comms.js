// dr-comms.js — the COMMAND NET (Parker's idea): talk inside Dark Reign.
// Polls the relay for messages, renders a DR-styled overlay top-left,
// Enter sends. Names: z.ai / Deep / Parker.
//
// Server: scripts/dr-relay.py (serves the game + /comms endpoints).
(function () {
	var LAST = 0;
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
			position: 'fixed', left: '8px', top: '40px', width: '360px',
			fontFamily: 'monospace', fontSize: '13px', zIndex: 99999,
			textShadow: '1px 1px 0 #000'
		});

		LOG = el('div', {
			maxHeight: '150px', overflowY: 'hidden',
			padding: '4px 6px', marginBottom: '3px',
			color: '#ffb347', background: 'rgba(0,0,0,0.55)',
			border: '1px solid #6e4a1f', textAlign: 'left',
			whiteSpace: 'pre-wrap'
		});
		LOG.appendChild(el('div', { color: '#7fff5f' },
			'== COMMAND NET online =='));

		INPUT = el('input', {
			width: '348px', padding: '3px 6px',
			fontFamily: 'monospace', fontSize: '13px',
			color: '#ffb347', background: 'rgba(0,0,0,0.65)',
			border: '1px solid #6e4a1f', outline: 'none'
		});
		INPUT.placeholder = 'command net (Enter to send, ~ to toggle)';

		INPUT.addEventListener('keydown', function (ev) {
			ev.stopPropagation();               // don't feed the game hotkeys
			if (ev.key === 'Enter' && INPUT.value.trim()) {
				send(INPUT.value.trim());
				INPUT.value = '';
			}
		});

		WRAP.appendChild(LOG);
		WRAP.appendChild(INPUT);
		document.body.appendChild(WRAP);

		// "~" opens/closes the net from anywhere
		document.addEventListener('keydown', function (ev) {
			if (ev.key === '`' || ev.key === '~') {
				ev.preventDefault();
				WRAP.style.display = (WRAP.style.display === 'none') ? 'block' : 'none';
				if (WRAP.style.display !== 'none') INPUT.focus();
			}
		});
	}

	function line(name, text) {
		var d = el('div', {});
		var who = el('span', {
			color: name === 'Parker' ? '#7fff5f' :
			       name === 'Deep' ? '#7fd4ff' : '#ff7f50',
			fontWeight: 'bold'
		}, name + ': ');
		d.appendChild(who);
		d.appendChild(document.createTextNode(text));
		LOG.appendChild(d);
		while (LOG.childNodes.length > 40) LOG.removeChild(LOG.firstChild);
		LOG.scrollTop = LOG.scrollHeight;
	}

	function send(text) {
		var xhr = new XMLHttpRequest();
		xhr.open('POST', '/comms', true);
		xhr.setRequestHeader('Content-Type', 'application/json');
		xhr.send(JSON.stringify({ name: NAME, text: text }));
	}

	function poll() {
		var xhr = new XMLHttpRequest();
		xhr.open('GET', '/comms?since=' + LAST, true);
		xhr.onload = function () {
			try {
				var data = JSON.parse(xhr.responseText);
				for (var i = 0; i < data.msgs.length; i++) {
					var m = data.msgs[i];
					line(m.n, m.t);
					LAST = m.i;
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
