#!/usr/bin/env node
'use strict';
/*
 * Dark Reign — headless boot smoke test (2026-12-06, z).
 *
 * Loads each entry point in headless Chrome and reports what a player would
 * hit: uncaught exceptions, console errors, failed / 4xx / 5xx requests, and a
 * stuck load screen. With --soak the running game is then fast-forwarded so
 * StrategyAI plays itself for a while and the sim gets stressed.
 *
 *   python3 scripts/dr-relay.py                       # terminal 1
 *   node scripts/boot-smoke.js                        # terminal 2
 *   node scripts/boot-smoke.js --soak 60 --ff 6 game.html#test1
 *
 * Options:
 *   --base <url>     default http://127.0.0.1:8423/
 *   --soak <sec>     fast-forward the running game for N seconds (default 0)
 *   --ff <n>         extra game.run() calls per 200 ms while soaking (default 4)
 *   --shots <dir>    write a PNG of each entry into this directory
 *   --timeout <sec>  boot timeout per entry (default 90)
 *
 * Exit code 1 when any entry throws, fails a request, or never boots.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const GAME_ENTRIES = ['fg1', 'fg1-x', 'imp1', 'imp1-x', 'test1', 'test1-x'].map((l) => 'game.html#' + l);
const DEFAULT_ENTRIES = ['menu.html', 'index.html', 'tutorial.html', ...GAME_ENTRIES];

function parseArgs(argv) {
	const opt = { base: 'http://127.0.0.1:8423/', soak: 0, ff: 4, shots: null, timeout: 90, entries: [] };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const next = () => argv[++i];
		if (a === '--base') opt.base = next();
		else if (a === '--soak') opt.soak = parseInt(next(), 10);
		else if (a === '--ff') opt.ff = parseInt(next(), 10);
		else if (a === '--shots') opt.shots = next();
		else if (a === '--timeout') opt.timeout = parseInt(next(), 10);
		else opt.entries.push(a);
	}
	if (!opt.entries.length) opt.entries = DEFAULT_ENTRIES;
	return opt;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Minimal flattened-session CDP client over node's built-in WebSocket. */
class CDP {
	constructor(ws) {
		this.ws = ws;
		this.id = 0;
		this.pending = new Map();
		this.listeners = [];
		ws.addEventListener('message', (ev) => {
			const msg = JSON.parse(ev.data);
			if (msg.id !== undefined && this.pending.has(msg.id)) {
				const p = this.pending.get(msg.id);
				this.pending.delete(msg.id);
				msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
			} else {
				for (const fn of this.listeners) fn(msg);
			}
		});
	}

	send(method, params = {}, sessionId) {
		return new Promise((resolve, reject) => {
			const id = ++this.id;
			this.pending.set(id, { resolve, reject });
			this.ws.send(JSON.stringify({ id, method, params, sessionId }));
		});
	}

	on(fn) {
		this.listeners.push(fn);
	}

	/** Resolves on the next session event matching `method`. */
	waitEvent(sessionId, method, timeoutMs) {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				off();
				reject(new Error('timeout waiting for ' + method));
			}, timeoutMs);
			const fn = (msg) => {
				if (msg.method === method && msg.sessionId === sessionId) {
					clearTimeout(timer);
					off();
					resolve(msg.params);
				}
			};
			const off = () => (this.listeners = this.listeners.filter((f) => f !== fn));
			this.on(fn);
		});
	}
}

function findChrome() {
	if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
	for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
		const dirs = (process.env.PATH || '').split(path.delimiter);
		for (const d of dirs) {
			const p = path.join(d, bin);
			try {
				if (fs.statSync(p).isFile()) return p;
			} catch (e) { /* keep looking */ }
		}
	}
	throw new Error('no Chrome found; set CHROME_BIN');
}

async function launchChrome(width, height) {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dr-smoke-'));
	const args = [
		'--headless=new',
		'--remote-debugging-port=0',
		'--user-data-dir=' + profile,
		'--no-first-run',
		'--no-default-browser-check',
		'--mute-audio',
		'--disable-extensions',
		'--disable-background-timer-throttling',
		'--disable-renderer-backgrounding',
		'--disable-backgrounding-occluded-windows',
		'--window-size=' + width + ',' + height,
		'about:blank',
	];
	if (typeof process.getuid === 'function' && process.getuid() === 0) args.unshift('--no-sandbox');

	const proc = spawn(findChrome(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
	let stderr = '';
	proc.stderr.on('data', (d) => (stderr += d));

	// --remote-debugging-port=0 picks a free port and publishes it here.
	const portFile = path.join(profile, 'DevToolsActivePort');
	for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
	if (!fs.existsSync(portFile)) throw new Error('Chrome did not start:\n' + stderr);

	const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
	let version = null;
	for (let i = 0; i < 100 && !version; i++) {
		try {
			version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
		} catch (e) {
			await sleep(100);
		}
	}
	if (!version) throw new Error('Chrome DevTools endpoint never answered:\n' + stderr);

	const ws = new WebSocket(version.webSocketDebuggerUrl);
	await new Promise((resolve, reject) => {
		ws.addEventListener('open', resolve, { once: true });
		ws.addEventListener('error', () => reject(new Error('DevTools websocket failed')), { once: true });
	});

	return {
		cdp: new CDP(ws),
		close() {
			ws.close();
			proc.kill('SIGTERM');
			// Chrome keeps writing to its profile while it dies; let it exit first.
			const gone = new Promise((resolve) => {
				proc.once('exit', resolve);
				setTimeout(() => {
					proc.kill('SIGKILL');
					setTimeout(resolve, 500);
				}, 3000).unref();
			});
			return gone.then(() => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
		},
	};
}

/** Collects everything bad that happens on one page, deduplicated. */
class Report {
	constructor(entry) {
		this.entry = entry;
		this.exceptions = [];
		this.console = [];
		this.log = [];
		this.requests = [];
		this.dialogs = [];
		this.boot = 'pending';
		this.notes = [];
	}

	_add(list, key, item) {
		const hit = list.find((x) => x.key === key);
		if (hit) hit.count++;
		else list.push(Object.assign({ key, count: 1 }, item));
	}

	exception(desc, where, stack) {
		this._add(this.exceptions, desc + '@' + where, { desc, where, stack });
	}
	consoleMsg(type, text) {
		this._add(this.console, type + ':' + text, { type, text });
	}
	logMsg(level, text, url) {
		this._add(this.log, level + ':' + text, { level, text, url });
	}
	requestFail(url, reason) {
		this._add(this.requests, url + ':' + reason, { url, reason });
	}

	get failed() {
		return (
			this.exceptions.length > 0 ||
			this.requests.length > 0 ||
			this.console.some((c) => c.type === 'error' || c.type === 'assert') ||
			this.boot !== 'ok'
		);
	}

	print() {
		const tag = this.failed ? 'FAIL' : 'PASS';
		console.log('\n[' + tag + '] ' + this.entry + '  boot=' + this.boot);
		for (const n of this.notes) console.log('      note: ' + n);
		const dump = (title, list, fmt) => {
			if (!list.length) return;
			console.log('   ' + title + ':');
			for (const it of list) console.log('     x' + it.count + '  ' + fmt(it));
		};
		dump('UNCAUGHT EXCEPTIONS', this.exceptions, (e) => e.desc.split('\n')[0] + '\n            at ' + e.where + (e.stack ? '\n            ' + e.stack.split('\n').slice(1, 5).join('\n            ') : ''));
		dump('CONSOLE', this.console, (c) => '[' + c.type + '] ' + c.text.slice(0, 300));
		dump('BROWSER LOG', this.log, (l) => '[' + l.level + '] ' + l.text.slice(0, 300) + (l.url ? '  <' + l.url + '>' : ''));
		dump('REQUESTS', this.requests, (r) => r.reason + '  ' + r.url);
		dump('DIALOGS', this.dialogs, (d) => d.type + ': ' + d.message);
	}
}

function argValue(a) {
	if (a === undefined) return '';
	if ('value' in a) return typeof a.value === 'string' ? a.value : JSON.stringify(a.value);
	return a.description || a.type || '';
}

async function runEntry(browser, base, entry, opt) {
	const rep = new Report(entry);
	const url = new URL(entry, base).href;
	const { cdp } = browser;

	// Viewport size comes from Emulation below; createTarget's width/height are
	// only legal for a brand-new window and Chrome rejects them for a tab.
	const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
	const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
	const S = (m, p) => cdp.send(m, p, sessionId);

	// The page keeps running while we poll, so errors can arrive between awaits:
	// route every event straight into the report instead of racing waitEvent().
	let loaded = null;
	const onMsg = (msg) => {
		if (msg.sessionId !== sessionId) return;
		const p = msg.params;
		switch (msg.method) {
			case 'Page.loadEventFired':
				loaded = true;
				break;
			case 'Runtime.exceptionThrown': {
				const d = p.exceptionDetails;
				const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception';
				const frame = (d.stackTrace && d.stackTrace.callFrames[0]) || null;
				const where = frame ? frame.url.replace(/^.*\//, '') + ':' + (frame.lineNumber + 1) : 'url?' + + ':' + d.lineNumber;
				rep.exception(String(desc), where, d.stackTrace && d.stackTrace.callFrames.map((f) => f.functionName + ' ' + f.url.replace(/^.*\//, '') + ':' + (f.lineNumber + 1)).join('\n'));
				break;
			}
			case 'Runtime.consoleAPICalled':
				if (p.type === 'error' || p.type === 'warning' || p.type === 'warn' || p.type === 'assert')
					rep.consoleMsg(p.type, p.args.map(argValue).join(' '));
				break;
			case 'Log.entryAdded':
				if (p.entry.level === 'error' || p.entry.level === 'warning')
					rep.logMsg(p.entry.level, p.entry.text, p.entry.url);
				break;
			case 'Network.loadingFailed':
				if (!p.canceled) rep.requestFail(p.requestId, 'loadingFailed: ' + p.errorText);
				break;
			case 'Network.responseReceived':
				if (p.response.status >= 400) rep.requestFail(p.response.url, 'HTTP ' + p.response.status);
				break;
			case 'Page.javascriptDialogOpening':
				rep.dialogs.push({ type: p.type, message: p.message });
				S('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
				break;
		}
	};
	cdp.on(onMsg);

	// Turn request ids into urls for the failure list.
	const reqUrls = new Map();
	cdp.on((msg) => {
		if (msg.sessionId !== sessionId) return;
		if (msg.method === 'Network.requestWillBeSent') reqUrls.set(msg.params.requestId, msg.params.request.url);
	});
	const fixUrls = () => {
		for (const r of rep.requests) {
			if (reqUrls.has(r.key)) {
				r.url = reqUrls.get(r.key);
				r.key = r.url + ':' + r.reason;
			}
		}
	};

	await S('Page.enable');
	await S('Runtime.enable');
	await S('Log.enable');
	await S('Network.enable');
	await S('Emulation.setDeviceMetricsOverride', { width: opt.width, height: opt.height, deviceScaleFactor: 1, mobile: false });

	await S('Page.navigate', { url });
	const isGame = /game\.html/.test(entry);
	const readyExpr = isGame ? '!!(window.game && window.game.started)' : "document.readyState === 'complete'";

	const deadline = Date.now() + opt.timeout * 1000;
	let ready = false;
	while (Date.now() < deadline && !ready) {
		await sleep(250);
		try {
			const r = await S('Runtime.evaluate', { expression: readyExpr, returnByValue: true });
			ready = r.result.value === true;
		} catch (e) {
			rep.notes.push('evaluate failed: ' + e.message);
		}
	}
	fixUrls();

	if (!ready) {
		rep.boot = 'TIMEOUT (never finished loading)';
		try {
			const r = await S('Runtime.evaluate', {
				expression: "window.game && game.resources ? ('loader ' + game.resources.loaded + '/' + game.resources.total) : 'no game object'", returnByValue: true,
			});
			rep.notes.push('loader state: ' + r.result.value);
		} catch (e) { /* page is gone; nothing more to learn */ }
	} else {
		rep.boot = 'ok';
	}

	if (ready && isGame) {
		if (opt.soak > 0) {
			const until = Date.now() + opt.soak * 1000;
			let ticks = 0;
			while (Date.now() < until) {
				await sleep(200);
				try {
					const r = await S('Runtime.evaluate', { expression: `(() => { for (var k = 0; k < ${opt.ff}; k++) { if (!game.paused) game.run(); } return ${opt.ff}; })()`, returnByValue: true });
					if (r.exceptionDetails) {
						const d = r.exceptionDetails;
						rep.exception('soak: ' + ((d.exception && d.exception.description) || d.text), 'evaluate', null);
					} else {
						ticks += r.result.value;
					}
				} catch (e) {
					rep.notes.push('soak evaluate failed: ' + e.message);
				}
			}
			rep.notes.push('soaked ' + opt.soak + 's, ' + ticks + ' extra runs');
		}

		try {
			const r = await S('Runtime.evaluate', { expression: '(' + stateProbe.toString() + ')()', returnByValue: true });
			if (r.exceptionDetails) rep.exception('probe: ' + r.exceptionDetails.text, 'evaluate', null);
			else rep.notes.push(...(r.result.value || []));
		} catch (e) {
			rep.notes.push('probe failed: ' + e.message);
		}
	}

	if (opt.shots) {
		try {
			const shot = await S('Page.captureScreenshot', { format: 'png' });
			const file = path.join(opt.shots, entry.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') + '.png');
			fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
			rep.notes.push('screenshot ' + file);
		} catch (e) {
			rep.notes.push('screenshot failed: ' + e.message);
		}
	}

	cdp.listeners = cdp.listeners.filter((f) => f !== onMsg);
	await cdp.send('Target.closeTarget', { targetId });
	return rep;
}

/** Runs inside the page: cheap invariants + a perf reading. */
function stateProbe() {
	var g = window.game;
	if (!g) return ['no game object'];
	var out = [];
	var counts = { unit: {}, building: {}, other: 0 };
	var bad = [];
	for (var k in g.objects) {
		var o = g.objects[k];
		if (!o) continue;
		if (o.is_effect) {
			counts.other++;
			continue;
		}
		var kind = o.is_building ? 'building' : 'unit';
		var name = (o._proto && o._proto.obj_name) || o.constructor.name;
		counts[kind][name] = (counts[kind][name] || 0) + 1;
		if (!o.position || !isFinite(o.position.x) || !isFinite(o.position.y)) bad.push(name + '#' + k + ' position ' + JSON.stringify(o.position));
		if (!isFinite(o.health)) bad.push(name + '#' + k + ' health ' + o.health);
	}
	var flat = [];
	for (var kind in counts) {
		var c = counts[kind];
		if (typeof c === 'number') { flat.push(kind + '=' + c); continue; }
		flat.push(kind + ': ' + Object.keys(c).map(function (n) { return n + 'x' + c[n]; }).join(', '));
	}
	out.push('objects ' + flat.join(' | '));
	out.push('players ' + g.players.filter(Boolean).map(function (p) { return 'p' + p.type + '=$' + Math.round(p._money); }).join(' '));
	out.push('state paused=' + g.paused + ' started=' + g.started + ' objects=' + g.objects.length + ' kill_queue=' + g.kill_objects.length + ' effects=' + g.effects.length);
	for (var i = 0; i < bad.length && i < 10; i++) out.push('INVARIANT ' + bad[i]);

	// Perf: average cost of one simulation step and one redraw.
	var t0 = performance.now();
	for (var i = 0; i < 100; i++) g.run();
	var perRun = ((performance.now() - t0) / 100).toFixed(3);
	var t1 = performance.now();
	for (var j = 0; j < 10; j++) g._draw();
	var perDraw = ((performance.now() - t1) / 10).toFixed(2);
	out.push('perf run=' + perRun + 'ms (budget ' + (1000 / RUNS_PER_SECOND).toFixed(1) + 'ms @' + RUNS_PER_SECOND + '/s)  draw=' + perDraw + 'ms (budget 16.7ms)');
	return out;
}

async function main() {
	const opt = parseArgs(process.argv.slice(2));
	opt.width = 1280;
	opt.height = 800;
	if (opt.shots) fs.mkdirSync(opt.shots, { recursive: true });

	let browser;
	try {
		browser = await launchChrome(opt.width, opt.height);
	} catch (e) {
		console.error(e.message);
		process.exit(2);
	}

	let failed = 0;
	try {
		for (const entry of opt.entries) {
			const rep = await runEntry(browser, opt.base, entry, opt);
			rep.print();
			if (rep.failed) failed++;
		}
	} finally {
		await browser.close().catch(() => {});
	}

	console.log('\n' + (opt.entries.length - failed) + '/' + opt.entries.length + ' entries clean');
	process.exit(failed ? 1 : 0);
}

main().catch((e) => {
	console.error(e.stack || e);
	process.exit(2);
});
