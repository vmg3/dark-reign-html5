#!/usr/bin/env node
'use strict';
/*
 * edge-probe.js — fullscreen edge-scroll diagnostic (2026-12-07, z).
 *
 * Launches HEADED Chrome in kiosk mode (true fullscreen: page == screen),
 * boots game.html#<level> and drives REAL trusted mouse events to the
 * literal screen edges via CDP Input.dispatchMouseEvent, sampling the
 * game viewport to answer: does edge-scroll pan at the actual screen
 * edges in fullscreen, and if not, why not?
 *
 *   node scripts/edge-probe.js [level]     (relay must be up; needs a display)
 *
 * Probes: left/right/top/bottom edge bands at several depths (0px, 1px,
 * 5px, 20px inside the screen), both corners of the bottom edge, and the
 * centre as control. Reports viewport deltas + in-page cursor/band state.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LEVEL = (process.argv[2] || 'test1').replace(/[^a-z0-9-]/gi, '');
const BASE = process.env.DR_BASE || 'http://127.0.0.1:8423/';
const SAMPLE_MS = 250, HOLD_MS = 1400;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
	constructor(ws) {
		this.ws = ws;
		this.id = 0;
		this.pending = new Map();
		ws.addEventListener('message', (ev) => {
			const msg = JSON.parse(ev.data);
			if (msg.id !== undefined && this.pending.has(msg.id)) {
				const p = this.pending.get(msg.id);
				this.pending.delete(msg.id);
				msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
			}
		});
	}
	send(method, params = {}, sessionId) {
		return new Promise((resolve, reject) => {
			const id = ++this.id;
			this.pending.set(id, { resolve, reject });
			this.ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
		});
	}
}

function findChrome() {
	if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
	for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium']) {
		for (const d of (process.env.PATH || '').split(path.delimiter)) {
			const p = path.join(d, bin);
			try { if (fs.statSync(p).isFile()) return p; } catch (e) { /* keep looking */ }
		}
	}
	throw new Error('no chrome found; set CHROME_BIN');
}

async function main() {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dr-edge-'));
	const proc = spawn(findChrome(), [
		'--kiosk',                       // true fullscreen: window == screen
		'--remote-debugging-port=0',
		'--user-data-dir=' + profile,
		'--no-first-run', '--no-default-browser-check',
		'--mute-audio', '--disable-extensions',
		'--disable-background-timer-throttling', '--disable-renderer-backgrounding',
		new URL('game.html#' + LEVEL, BASE).href,
	], { stdio: ['ignore', 'ignore', 'pipe'] });

	const portFile = path.join(profile, 'DevToolsActivePort');
	for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
	const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
	let version = null;
	for (let i = 0; i < 60 && !version; i++) {
		try { version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (e) { await sleep(100); }
	}
	const ws = new WebSocket(version.webSocketDebuggerUrl);
	await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('ws fail')), { once: true }); });
	const cdp = new CDP(ws);

	// attach to the page target kiosk opened
	const { targetInfos } = await cdp.send('Target.getTargets');
	const page = targetInfos.find((t) => t.type === 'page');
	const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
	const S = (m, p) => cdp.send(m, p, sessionId);
	await S('Page.enable');
	await S('Runtime.enable');

	// wait for boot
	const bootDeadline = Date.now() + 60000;
	let booted = false;
	while (Date.now() < bootDeadline && !booted) {
		await sleep(400);
		try {
			const r = await S('Runtime.evaluate', { expression: '!!(window.game && game.started)', returnByValue: true });
			booted = r.result.value === true;
		} catch (e) { /* page still navigating */ }
	}
	if (!booted) throw new Error('game never booted');
	await sleep(1000);

	const evalp = async (expr) => (await S('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;
	const geom = await evalp(`(() => ({
		win: [innerWidth, innerHeight],
		play: [VIEWPORT_SIZE_X - RIGHT_FRAME_X, VIEWPORT_SIZE_Y - TOP_BAR_Y],
		canvas: (() => { const b = document.getElementById('mouseview').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; })(),
		maxMove: { ...MousePointer.max_movement },
		edgeScroll: GAMECONFIG.edgeScroll,
		fullscreen: !!document.fullscreenElement,
	}))()`);
	console.log('GEOM ' + JSON.stringify(geom));
	const W = geom.win[0], H = geom.win[1];   // REAL screen size (kiosk overrides --window-size)

	const move = async (x, y) => {
		await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
	};
	const vp = () => evalp('[game.viewport_x, game.viewport_y]');

	async function probeEdge(name, x, y) {
		// park the viewport so the edge being probed has room to move
		// (a view already clamped at that edge reads as "no pan" wrongly)
		if (name.indexOf('right') === 0) await evalp('game.moveViewport(0, game.viewport_y / CELL_SIZE, false)');
		if (name.indexOf('left') === 0) await evalp('game.moveViewport(MousePointer.max_movement.x / CELL_SIZE, game.viewport_y / CELL_SIZE, false)');
		if (name.indexOf('top') === 0) await evalp('game.moveViewport(game.viewport_x / CELL_SIZE, MousePointer.max_movement.y / CELL_SIZE, false)');
		if (name.indexOf('bottom') === 0) await evalp('game.moveViewport(game.viewport_x / CELL_SIZE, 0, false)');
		await move(Math.round(W / 2), Math.round(H / 2));   // neutral
		await sleep(400);
		const v0 = await vp();
		// wiggle into the position (a single mouseMoved to a fresh spot can
		// arrive before the previous move is processed)
		await move(x, y);
		await sleep(120);
		await move(x, y);
		const t0 = Date.now();
		let last = v0;
		while (Date.now() - t0 < HOLD_MS) {
			await move(x, y);                                // keep events flowing like a real held cursor
			await sleep(SAMPLE_MS);
			last = await vp();
		}
		const state = await evalp(`({ pos: { ...MousePointer.position }, mm: [game.viewport_move_mouse_x, game.viewport_move_mouse_y], show: MousePointer.show_cursor, vp: [game.viewport_x, game.viewport_y], max: { ...MousePointer.max_movement }, client: { ...MousePointer.client } })`);
		const dx = last[0] - v0[0], dy = last[1] - v0[1];
		console.log(`EDGE ${name.padEnd(16)} screen(${x},${y}) -> dv [${dx},${dy}] ${dx || dy ? 'PAN OK' : 'no pan'} vp[${state.vp}] max[${state.max.x},${state.max.y}] mousePos(${state.pos.x},${state.pos.y}) mm[${state.mm}] client(${state.client.x},${state.client.y})`);
		return { dx, dy };
	}

	const rows = [
		['left@0px', 0, Math.round(H / 2)],
		['left@29px', 29, Math.round(H / 2)],
		['right@W-1(map x< W-192)', Math.min(W - 1, geom.play[0] - 5), Math.round(H / 2)],
		['right@W-1 over build cell', W - 1, 140],
		['right@W-1 over panel art', W - 1, Math.round(H / 2)],
		['right@W-40 over panel art', W - 40, Math.round(H / 2)],
		['right@W-31 over build cell', W - 31, 140],
		['bottom@H-1 over minimap', Math.round(W / 2) + 150, H - 1],
		['bottom@H-1 over map', Math.round(W / 3), H - 1],
		['top@y40 over map', 400, 40],
		['top@y16 over toolbar', 400, 16],
		['centre(control)', 500, 400],
	];
	for (const [name, x, y] of rows) await probeEdge(name, x, y);

	// cleanup
	await S('Runtime.evaluate', { expression: 'true' }).catch(() => {});
	ws.close();
	proc.kill('SIGTERM');
	setTimeout(() => proc.kill('SIGKILL'), 2000).unref();
	await sleep(500);
	fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10 });
	console.log('DONE');
}

main().catch((e) => { console.error('PROBE FAILED: ' + (e.stack || e)); process.exit(2); });
