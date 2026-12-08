/*
 * Scenario — end conditions + alliances (2026-12-08, z, Plan 2 groundwork).
 *
 * Spec: Auran's AIP & Scenario End Conditions Guide (Parker's info kit,
 * digested in ../../INFO-KIT-TE-AIP.md):
 *   - Default end condition = kill all NON-ALLIED teams (a .END tree
 *     overrides per mission — 27 of 82 ISO missions carry one; the
 *     other 55 use this default).
 *   - No explicit lose state: you lose only when another team's
 *     kill-all is satisfied first (donations can revive a dead team,
 *     so your side being down is not instantly over while allies live).
 *   - SetAlliance(t0..t7): 0 enemy / 1 neutral / 2 ally, per-team
 *     asymmetric view; default = everyone enemy.
 *
 * The 2013 port's rule (human out -> lose, COMPUTER1 out -> win) is the
 * special case where the matrix is absent — kept verbatim as the
 * legacy fast-path so fg1/imp1/test1 behave exactly as before.
 *
 * The future .SCN level loader calls Scenario.setup(matrix, humanTeam)
 * with rows straight out of scripts/scn-parse.js (team.alliance).
 */
var Scenario = {

	/* alliance[p][q] = p's view of q: 0 enemy / 1 neutral / 2 ally. */
	alliance: null,
	humanTeam: PLAYER_HUMAN,

	reset: function()
	{
		this.alliance = null;
		this.humanTeam = PLAYER_HUMAN;
	},

	setup: function(alliance, humanTeam)
	{
		this.alliance = alliance;
		this.humanTeam = (humanTeam === undefined) ? PLAYER_HUMAN : humanTeam;
	},

	/* Relationship of a to b (0 enemy / 1 neutral / 2 ally). Without a
	 * matrix the port's world is human-vs-computer1, everyone else
	 * neutral — the legacy semantics, spelled out so callers can ask. */
	rel: function(a, b)
	{
		if (a === b)
			return 2;
		if (!this.alliance)
		{
			var enemyPair = (a === PLAYER_HUMAN && b === PLAYER_COMPUTER1) ||
			                (a === PLAYER_COMPUTER1 && b === PLAYER_HUMAN);
			return enemyPair ? 0 : 1;
		}
		var row = this.alliance[a];
		return (row && row[b] !== undefined) ? row[b] : 1;
	},

	/* The GAME's merged view (CK guide, Players Menu: "only one side has
	 * to be an enemy for both to become enemies, but both sides have to
	 * be set to allies for them to ally"). End-condition checks must use
	 * this, not one team's raw view. */
	relMerged: function(a, b)
	{
		if (a === b)
			return 2;
		var ab = this.rel(a, b), ba = this.rel(b, a);
		if (ab === 0 || ba === 0)
			return 0;
		if (ab === 2 && ba === 2)
			return 2;
		return 1;
	},

	/* Counts living units + buildings per player, then applies the end
	 * rules. Returns 'win' | 'lose' | null (null = game goes on). */
	checkGameOver: function(objects)
	{
		var counts = {};
		for (var i in objects)
		{
			var o = objects[i];
			if (o instanceof AbstractBuilding || o instanceof AbstractUnit)
				counts[o.player] = (counts[o.player] || 0) + 1;
		}

		// Legacy fast-path — byte-for-byte the 2013 rule.
		if (!this.alliance)
		{
			if (!counts[PLAYER_HUMAN])
				return 'lose';
			if (!counts[PLAYER_COMPUTER1])
				return 'win';
			return null;
		}

		var self = this;
		var alive = function(p) { return (counts[p] || 0) > 0; };
		var me = this.humanTeam;

		// A team t has "won" when every team it does not call ally is dead.
		var teamWon = function(t)
		{
			for (var r = 0; r < PLAYERS_COUNT; r++)
			{
				if (r === t || self.relMerged(t, r) === 2)
					continue;
				if (alive(r))
					return false;
			}
			return true;
		};

		// My side (me + my allies) still fields something?
		var sideAlive = alive(me);
		for (var s = 0; s < PLAYERS_COUNT && !sideAlive; s++)
			if (s !== me && this.relMerged(me, s) === 2 && alive(s))
				sideAlive = true;

		// Lose first: another team satisfied its kill-all, or our whole
		// side is gone (the manual's "no lose state — you lose when
		// another team wins"; donations can still bring a team back).
		for (var q = 0; q < PLAYERS_COUNT; q++)
		{
			if (q === me || this.relMerged(me, q) === 2)
				continue;
			if (teamWon(q) && !sideAlive)
				return 'lose';
		}
		if (!sideAlive)
			return 'lose';

		// I win when every non-ally of mine is dead (kill-all non-allies).
		var iWon = true;
		for (var p = 0; p < PLAYERS_COUNT; p++)
		{
			if (p === me || this.relMerged(me, p) === 2)
				continue;
			if (alive(p))
			{
				iWon = false;
				break;
			}
		}
		return iWon ? 'win' : null;
	}
};

if (typeof module !== 'undefined' && module.exports)
	module.exports = Scenario;
