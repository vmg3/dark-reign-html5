/*
 * AIKnobs — the enemy brain's knob surface (2026-12-08, z, Parker's
 * "enemy AI with knobs" task — the start of the coachable-AI thread).
 *
 * Design (ENEMY-AI-KNOBS.md): StrategyAI keeps its constants and UCP
 * exactly as they were; AIKnobs is the configuration surface that
 * writes them. One preset = a difficulty/personality: a handful of
 * StrategyAI constants + a mini-.AIP build program (the REAL BUCS
 * line grammar, fed through EconomyAI.parseAIP — the same parser the
 * ISO campaign files use). That keeps the learning path open: a
 * preset can later point at an actual .AIP file instead of inline
 * lines, and the strategy brain never knows the difference.
 *
 * 'radec' is byte-for-byte the pre-knobs behaviour (see strategy.js
 * constants + _makeDefaultUCP), so loading it changes nothing — the
 * guarantee suite #8 checks.
 *
 * Presets are named for Dark Reign's commanders (archive.js), ordered
 * roughly by threat: recruit < radec < martel < trilkin < togra.
 */
var AIKnobs = {

	presets: {

		// The teaching wheels: slow to think, reluctant to attack, thin
		// army. Still plays the whole game (eco -> army -> waves).
		recruit: {
			label: 'Recruit',
			constants: {
				TICK_RUNS: 300, DEFEND_RADIUS: 8, ATTACK_ARMY_SIZE: 8,
				START_MONEY: 8000, TARGET_TURRETS: 2, MAX_LAUNCH_PADS: 1,
				// ~180s: the teaching wheels hold their first wave so a new
				// player can get their first rig out (Parker 12-10).
				ATTACK_GRACE_RUNS: 9000
			},
			ucp: [
				'30, "Construction Rig", NUMBER_TO_HAVE, 1;',
				'20, "Freighter", NUMBER_TO_HAVE, 2;',
				'10, "Spider Bike", NUMBER_TO_HAVE, 2;',
				'10, "Raider", NUMBER_TO_HAVE, 1;',
				'5, "Guardian", RATIO_TO_HAVE, 1;'
			]
		},

		// Jeb Radec, Freedom Guard commander — the baseline: exactly the
		// constants and build program StrategyAI shipped with.
		radec: {
			label: 'Radec (default)',
			constants: {
				TICK_RUNS: 100, DEFEND_RADIUS: 12, ATTACK_ARMY_SIZE: 4,
				START_MONEY: 15000, TARGET_TURRETS: 4, MAX_LAUNCH_PADS: 1,
				ATTACK_GRACE_RUNS: 4500   // ~90s opening build-up
			},
			ucp: [
				'30, "Construction Rig", NUMBER_TO_HAVE, 1;',
				'20, "Freighter", NUMBER_TO_HAVE, 2;',
				'10, "Spider Bike", NUMBER_TO_HAVE, 2;',
				'10, "Raider", NUMBER_TO_HAVE, 2;',
				'5, "Guardian", RATIO_TO_HAVE, 3;',
				'5, "Exterminator", RATIO_TO_HAVE, 2;'
			]
		},

		// Benth Martel, the defender: wider perimeter, heavier economy,
		// guardian-tilted, fortifies with turrets & expands water pads.
		martel: {
			label: 'Martel (defensive)',
			constants: {
				TICK_RUNS: 100, DEFEND_RADIUS: 18, ATTACK_ARMY_SIZE: 5,
				START_MONEY: 20000, TARGET_TURRETS: 7, MAX_LAUNCH_PADS: 2,
				ATTACK_GRACE_RUNS: 3000   // ~60s; fortifies before punching
			},
			ucp: [
				'30, "Construction Rig", NUMBER_TO_HAVE, 1;',
				'20, "Freighter", NUMBER_TO_HAVE, 3;',
				'10, "Spider Bike", NUMBER_TO_HAVE, 2;',
				'10, "Raider", NUMBER_TO_HAVE, 2;',
				'5, "Guardian", RATIO_TO_HAVE, 5;',
				'5, "Exterminator", RATIO_TO_HAVE, 2;'
			]
		},

		// Gregor Trilkin, merciless: thinks fast, waves at 3, raider-heavy.
		trilkin: {
			label: 'Trilkin (aggressive)',
			constants: {
				TICK_RUNS: 60, DEFEND_RADIUS: 10, ATTACK_ARMY_SIZE: 3,
				START_MONEY: 20000, TARGET_TURRETS: 3, MAX_LAUNCH_PADS: 2,
				ATTACK_GRACE_RUNS: 0      // merciless = instant pressure
			},
			ucp: [
				'30, "Construction Rig", NUMBER_TO_HAVE, 1;',
				'20, "Freighter", NUMBER_TO_HAVE, 2;',
				'10, "Spider Bike", NUMBER_TO_HAVE, 3;',
				'10, "Raider", NUMBER_TO_HAVE, 4;',
				'5, "Guardian", RATIO_TO_HAVE, 2;',
				'5, "Exterminator", RATIO_TO_HAVE, 3;'
			]
		},

		// Togra. Everything at once, sooner, with more money. Good luck.
		togra: {
			label: 'Togra (nightmare)',
			constants: {
				TICK_RUNS: 40, DEFEND_RADIUS: 14, ATTACK_ARMY_SIZE: 2,
				START_MONEY: 30000, TARGET_TURRETS: 6, MAX_LAUNCH_PADS: 2,
				ATTACK_GRACE_RUNS: 0      // nightmare = instant pressure
			},
			ucp: [
				'30, "Construction Rig", NUMBER_TO_HAVE, 1;',
				'20, "Freighter", NUMBER_TO_HAVE, 3;',
				'10, "Spider Bike", NUMBER_TO_HAVE, 3;',
				'10, "Raider", NUMBER_TO_HAVE, 4;',
				'5, "Guardian", RATIO_TO_HAVE, 3;',
				'5, "Exterminator", RATIO_TO_HAVE, 4;'
			]
		}
	},

	DEFAULT: 'radec',
	current: null,

	list: function()
	{
		var out = [];
		for (var k in this.presets)
			out.push(k);
		return out;
	},

	/* Push a preset into a StrategyAI-shaped brain. Uses EconomyAI so
	 * the UCP lines go through the real BUCS parser. Returns the brain
	 * for chaining. */
	apply: function(brain, name)
	{
		name = name || this.DEFAULT;
		var preset = this.presets[name];
		if (!preset)
			throw new Error('AIKnobs: no preset named ' + name);
		if (typeof EconomyAI === 'undefined')
			throw new Error('AIKnobs: EconomyAI not loaded');

		for (var k in preset.constants)
			brain[k] = preset.constants[k];

		var parsed = EconomyAI.parseAIP(preset.ucp.join('\n'));
		brain.ucp = EconomyAI.makeUCP('AIKNOBS_' + name.toUpperCase(), -1, -1, parsed.lines);
		brain.presetName = name;

		this.current = name;
		return brain;
	}
};

if (typeof module !== 'undefined' && module.exports)
	module.exports = AIKnobs;
