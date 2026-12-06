// art_map.js — 2026-12-06 (z, D18b): which theme directory actually holds
// each building's art in this repo. Both upstream themes are INCOMPLETE
// (jungle lost the Freedom Guard set in the 2025-08-08 reorg; snow never
// had most Imperium/Civilian structures), so a themed path for e.g.
// fg_headquarter on a jungle level was a GUARANTEED 404 before the
// loader's snow fallback could rescue it. Consulting this table first
// means every art request goes straight to a directory that exists:
// zero 404s, zero console noise, one HTTP request per file instead of two.
//
// Keys missing from the table (new art added later) fall back to the old
// behaviour: request CurrentLevel.theme, let the loader's one-shot theme
// fallback handle it. Kept honest by scripts/test-art.js — run it after
// touching anything under images/buildings (it prints a --write command).
var ART_THEMES = {
	air_defence_site: ["jungle"],
	assembly_plant: ["jungle", "snow"],
	assembly_plant2: ["jungle"],
	camera_tower: ["jungle"],
	center_bridge: ["jungle"],
	civilian_horizontal_bridge: ["snow"],
	civilian_vertical_bridge: ["jungle"],
	fg_headquarter: ["snow"],
	fg_laser_turret: ["snow"],
	field_hospital: ["jungle"],
	horizontal_bridge: ["jungle"],
	im_headquarter: ["jungle", "snow"],
	im_headquarter2: ["jungle"],
	im_headquarter3: ["jungle"],
	neutron_accelerator: ["jungle"],
	plasma_turret: ["jungle", "snow"],
	rearming_deck: ["jungle"],
	repair_station: ["jungle"],
	rift_creator: ["jungle"],
	small_wall1: ["snow"],
	small_wall2: ["snow"],
	taelon_mine: ["jungle", "snow"],
	taelon_power: ["jungle", "snow"],
	temporal_gate: ["jungle"],
	training_facility: ["jungle", "snow"],
	training_facility2: ["jungle"],
	vertical_bridge: ["jungle"],
	water_launch: ["jungle", "snow"],
	water_well: ["jungle", "snow"]
};

// Directory (with trailing slash) that actually holds res_key's art for
// the current level, or the level's own theme when the table doesn't know.
function buildingArtDir(res_key)
{
	var themes = ART_THEMES[res_key];
	if (themes && themes.indexOf(CurrentLevel.theme) === -1)
		return 'images/buildings/' + themes[0] + '/' + res_key + '/';
	return 'images/buildings/' + CurrentLevel.theme + '/' + res_key + '/';
}
