// AIP-style budget-account economy planner (roadmap item 2).
//
// This is a port of the 1997 UNIT_CONSTRUCTION_PROGRAM / ACCOUNT spec from
// the original game's plaintext AI (iso-extract/INSTALL/DATA/DARK/AIP/):
//   AIPDEF.H defines UCPs (named accounts with budget + max_reserve) whose
//   ACCOUNT line items are { priority, item_name, build_type, build_amount }
//   with build types NUMBER_TO_HAVE / NUMBER_TO_BUILD / RATIO_TO_BUILD /
//   RATIO_TO_HAVE. Per the spec comments: RATIO items may only occur in the
//   lowest priority level of an account, and all line-items of the same
//   priority must share the same build type.
//
// Strategy.js asks "should build X (defense) or Y (attack) or Z (resource)".
// This module answers the Z: given current unit counts it returns an ordered
// list of build intents, highest priority deficit first.
//
// The planner is PURE: it never touches game state. The caller prices each
// intent (item costs live in the game data) and commits money via reserve().
// Pure = testable with node, swappable between AI drivers.

var EconomyAI = {

	BUILD_TYPE: {
		NUMBER_TO_HAVE: 1,
		NUMBER_TO_BUILD: 2,
		RATIO_TO_BUILD: 3,
		RATIO_TO_HAVE: 4
	},

	// Parse the plaintext AIP account format:
	//     19, "fh1", NUMBER_TO_HAVE, 1;
	// Comments (// and blank lines) are skipped. Returns an object with
	// { lines: [...], errors: [...] } — unparsable lines are reported, not
	// fatal (D1 lesson: one broken line must never freeze the planner).
	parseAIP: function(text)
	{
		var lines = [];
		var accounts = [];
		var ratios = [];
		var errors = [];
		var re = /^\s*(-?\d+)\s*,\s*"([^"]+)"\s*,\s*(NUMBER_TO_HAVE|NUMBER_TO_BUILD|RATIO_TO_BUILD|RATIO_TO_HAVE)\s*,\s*(-?\d+)\s*;/;
		// UCP account headers: "Slush_fund", UNLIMITED, UNLIMITED;
		//                      "Base_building", 40, 4000;   (percent, reserve cap)
		var re_acct = /^\s*"([^"]+)"\s*,\s*(UNLIMITED|-?\d+)\s*,\s*(UNLIMITED|-?\d+)\s*;/;
		// Ratio tables: "FGSkyBike", "FGMediumTank", 0.5;  (keep A at 0.5x B)
		// bare form "FGMercenary", 1.0; = A at 1.0x the whole army
		var re_ratio = /^\s*"([^"]+)"\s*(?:,\s*"([^"]+)")?\s*,\s*([\d.]+)\s*;/;
		var un = function(v) { return v === 'UNLIMITED' ? -1 : parseInt(v, 10); };

		// AIPs carry C-style banner comments as well as // notes (the real
		// FDMED1.AIP opens with a big /* ... */ banner) — strip blocks first
		text = text.replace(/\/\*[\s\S]*?\*\//g, '');

		text.split(/\r?\n/).forEach(function(raw, idx)
		{
			var line = raw.replace(/\/\/.*$/, '');
			if (!line.trim())
			{
				return;
			}
			var m = line.match(re);
			if (!m)
			{
				var a = line.match(re_acct);
				if (a)
				{
					accounts.push({
						name: a[1],
						budget: un(a[2]),
						max_reserve: un(a[3])
					});
					return;
				}
				var r = line.match(re_ratio);
				if (r)
				{
					ratios.push({
						item_name: r[1],
						base_name: r[2] || null, // null = vs whole army
						ratio: parseFloat(r[3])
					});
					return;
				}
				// Section headers (#END_DATA etc.) and prose are expected noise
				if (!/^#|^\s*-|^-{3,}/.test(line))
				{
					errors.push({ line: idx + 1, text: raw.trim().substring(0, 80) });
				}
				return;
			}
			lines.push({
				priority: parseInt(m[1], 10),
				item_name: m[2],
				build_type: m[3],
				build_amount: parseInt(m[4], 10)
			});
		});

		return { lines: lines, accounts: accounts, ratios: ratios, errors: errors };
	},

	// Build a UCP (Unit Construction Program) around parsed lines.
	// budget = how much money feeds the account, max_reserve = cap on funds
	// held back for it (AIPDEF.H). UNLIMITED = -1 per the header.
	makeUCP: function(account_name, budget, max_reserve, lines)
	{
		return {
			account_name: account_name,
			budget: budget,
			max_reserve: (max_reserve === undefined) ? -1 : max_reserve,
			lines: lines
		};
	},

	// Core evaluation. counts = { item_name: owned_qty }, total_units = the
	// denominator for RATIO_* lines. Returns intents sorted by priority
	// (highest first), then by spec line order within a tier:
	//   [{ item_name, qty, priority, build_type }]
	//
	// Semantics per AIPDEF.H:
	//   NUMBER_TO_HAVE  -> order the DEFICIT (want - have)
	//   NUMBER_TO_BUILD -> order this many when the tier is up (a batch size)
	//   RATIO_TO_HAVE   -> want = amount * total_units, order the deficit
	//   RATIO_TO_BUILD  -> batch of amount * total_units
	// RATIO_* tiers must be the account's lowest priority; tiers must be
	// type-consistent (violations land in the returned .errors, the tier is
	// skipped, never frozen — D1).
	plan: function(ucp, counts, total_units)
	{
		counts = counts || {};
		total_units = total_units || 0;

		var out = { intents: [], errors: [] };
		if (!ucp.lines || !ucp.lines.length)
		{
			return out;
		}

		// group into priority tiers, descending
		var tiers = {};
		ucp.lines.forEach(function(l)
		{
			(tiers[l.priority] = tiers[l.priority] || []).push(l);
		});
		var prios = Object.keys(tiers).map(Number).sort(function(a, b) { return b - a; });
		var lowest_prio = prios[prios.length - 1];

		prios.forEach(function(prio)
		{
			var tier = tiers[prio];
			var type = tier[0].build_type;
			var mixed = tier.some(function(l) { return l.build_type !== type; });
			if (mixed)
			{
				out.errors.push({ priority: prio, problem: 'mixed build types in one priority tier (spec: same type per tier)' });
				return;
			}
			var is_ratio = (type === 'RATIO_TO_BUILD' || type === 'RATIO_TO_HAVE');
			if (is_ratio && prio !== lowest_prio)
			{
				out.errors.push({ priority: prio, problem: 'RATIO build type outside the lowest priority tier (spec violation), tier skipped' });
				return;
			}

			tier.forEach(function(l)
			{
				var want, qty;
				var have = counts[l.item_name] || 0;

				if (type === 'NUMBER_TO_HAVE')
				{
					want = l.build_amount;
					qty = want - have;
				}
				else if (type === 'RATIO_TO_HAVE')
				{
					want = Math.round(l.build_amount * total_units);
					qty = want - have;
				}
				else if (type === 'NUMBER_TO_BUILD')
				{
					qty = l.build_amount;
				}
				else // RATIO_TO_BUILD
				{
					qty = Math.round(l.build_amount * total_units);
				}

				if (qty > 0)
				{
					out.intents.push({
						item_name: l.item_name,
						qty: qty,
						priority: prio,
						build_type: type
					});
				}
			});
		});

		return out;
	},

	// Reserve accounting: the caller prices intents and commits money here.
	// Budget UNLIMITED (-1) never blocks (AIPDEF.H). Returns true if the
	// full amount fits inside the account's remaining budget.
	reserve: function(ucp, committed, amount)
	{
		if (ucp.budget === -1)
		{
			return true;
		}
		return (committed + amount) <= ucp.budget;
	}
};

// node harness support (game loads this as a plain global; no modules in 2013)
if (typeof module !== 'undefined' && module.exports)
{
	module.exports = EconomyAI;
}
