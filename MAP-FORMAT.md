# MAP FORMAT — decoded (2026-12-08, z)

The original .MAP binary, reverse-engineered from DKREIGN.EXE's loader
(two `cmp eax, "MAP_"` compares at VA 0x419501 = load, 0x41AC80 =
version probe; tail reader found via the probe's caller at 0x4b4090)
and verified against all 97 maps (82 ISO + 15 community/extra).
Every row of every layer decodes to exactly `width` cells; the payload
is consumed to the last byte. Sources of ground truth: M01F.SCN trees,
buildings and regions; the 7-byte/0x210 legacy path in the loader.

## File layout

```
HEADER (20 bytes)
  +0   4   magic "MAP_"
  +4   4   version u32  — all known maps: 0x0300; loader also accepts
                               0x200/0x210 (legacy, see below)
  +8   4   width u32        (60..250 seen)
  +12  4   height u32
  +16  4   constant 2       — NOT terrain (2 on all 97 maps incl. every
                               terrain); loader reads it as part of the
                               header, meaning unknown (maybe cell size)

TILE ARRAY  (width*height records of 6 bytes, v0x300, read RAW)
  +20  6/cell { u16 fields; u8 class; u8 s3; u8 s4; u8 s5 }
       - u16: 12-bit field set (layout from the 0x210 unpack loop,
         see below); observed bit3 set on some cells (0x8 values) —
         refine during art mapping.
       - u16 & 7 == 7 on tree tiles, == 1 on plain ground (M01F) —
         low 3 bits carry a passability/type code.
       - byte2 = terrain class (5 bits; the loader copies it into the
         runtime cell bits 0-4 AND mirrors it to bits 10-14 at
         0x419b76). Class histograms per map are stable.
       - TILE SEMANTICS (CK guide, Terrain Menu): a tileset is 16
         tiles × 8 variations, 24×24 px. Tile 1 = water, 2-4 normal
         ground, 5-6 muddy, 7-8 rough, 9-10 road/building base,
         11-12 hill slopes, 13-16 cliffs (the Autoridge set). The
         12-bit u16 very likely packs tile index + variation (+ blend
         mask); correlate against the tile art when the FTG/SPR
         decode lands (PAKUTILS source has the .FTG format).

LEGACY PATH (version 0x200/0x210 only): 7-byte records + bit-unpack
loop producing the same in-memory 6-byte cell:
     dst.u16[0:3]  = src.dword & 7          (0x210 variant: & 0xf)
     dst.u16[4:6]  = (src.dword >> 12) & 3  (0x210: >> 16)
     dst.u16[6:9]  = (src.dword >> 14) & 7  (0x210: >> 18)
     dst.u16[9:12] = (src.dword >> 17) & 7  (0x210: >> 21)
     dst.byte2     = src.byte4; bytes 3-5 = 0
  No 0x200/0x210 map exists in the corpus (97/97 are 0x300).

TAIL (everything after the tile array)
  intro u32 ×3: { 1, 256, payloadSize }   payloadSize = len(tail) - 12
  gate  u32  : must be 2 (checked at 0x4b40af)
  then up to 16 LAYERS (loop cap 0x10 at 0x4b41c9; 10 used in practice,
  then two empty and EOF), each stored to the global table at 0x698990:

    LAYER ::= u32 flag          (1 = present, 0 = absent/empty)
              u32 rows          (= height)
              rows × ROW
    ROW    ::= u32 runlen
               runlen × u16 RLE pair (count, value)

    Per ROW the (count,value) pairs sum EXACTLY to width. Rows are
    complete grids, not overlays — verified per-row on all maps.

  Observed layer contents (M01F, 8JUNGLE, TACTICS, SANTA, M09F):
    L00 = L02 = L03 = L04 = L08  (identical grid, 5 copies)
    L01 = L05 = L06              (second grid, 3 copies; strictly
                                  fewer 0-cells than the first —
                                  two passability domains, e.g.
                                  ground vs flyer)
    L07 = all 1s;  L09 = all 0s  (constant layers)
    Values: mostly {0,1}; special cells/clusters of higher values =
      pathfinding zone ids (M09F has ~100 single-cell domains + multi-
      cell clusters; M01F has two single special cells at (14,47)=2 —
      inside SCN region 1241 — and (58,57)=3).
  Semantics: pathfinding domain maps (cf. `pathsrch.pathcell` in the
  EXE strings), NOT terrain classes (histograms don't match byte2) and
  NOT resources (see below).

## RESOURCES ARE NOT IN THE MAP — they are SCN buildings!

  DefineBuildingType(impmn) = "Common Taelon Mine" (Taelon_Extractor)
  DefineBuildingType(impww) = Water Extractor (the spring)
  M01F.SCN: impmn ×4, impww ×6, cc/cp/civsub = the civilian town.
  The port already has both classes (TaelonMineBuilding 'Taelon',
  WaterWellBuilding 'Pure Water Spring').

## Loader references (DKREIGN.EXE, image base 0x400000)

  0x419470  tile-array loader (header checks, malloc 7*w*h legacy /
            malloc 6*w*h v0x300, fread, cell init, fclose)
  0x41AC50  version probe (reads magic+ver+w+h, ver ∈ {0x200,0x210,0x300})
  0x4B4090  tail/layer reader (gate==2, 16-layer loop, global 0x698990)
  error strings + source line numbers around 0x5a6620-0x5a68xx.

## Converter implications (Plan 2)

  A mission = .SCN (teams/alliances/units/buildings incl. resources/
  regions/special-forces) + .MAP (terrain + domains). To boot a real
  campaign mission in the port we still need:
  1. u16 tile-field -> tile art mapping (needs the terrain tilesets in
     ISO GRAPHICS/; the 5-bit variants + 12-bit index)
  2. SCN proto names -> port classes (fg1/imp1/fh1/impmn/impww/...)
  3. .MAP -> the port's map.js shape (size, map_tiles, types from
     byte2 + domains)
  scripts/scn-parse.js + this document cover the rest.
```

## Changelog of this investigation

- First pass misread records as 6-byte with a constant tail `06 24 49 92`
  (it was bit-pattern coincidence in the u16 fields) and a "tail at
  +21620" (the true array is 20 + w*h*6 — same number, but the tail
  header and layer framing were unread).
- Found the loader by disassembling the `cmp eax, "MAP_"` sites; the
  tail reader by walking callers of the version probe.
- The (1, w) section markers are LAYER HEADERS, not section headers;
  the "missing 692 cells" mystery was section-level sums over
  row-framed data — per-row sums are exact.
