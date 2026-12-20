// Spec test (6): every non-bleed layer inside the safe inset; no layer on the message side's noArtZones.
import { describe, expect, it } from "vitest";
import { rectOf, validateEntry } from "../src/index.js";
import type { Rect } from "../src/types.js";
import { disk, entryFromDisk, layerOf, schema1, tokensOf } from "./helpers.js";

const { tokens, fonts } = disk();
const found = (e: unknown, code: string) => validateEntry(e, tokens, fonts).filter((p) => p.code === code).map((p) => p.where);

describe("(6) the safe inset and the no-art zones", () => {
  it("the tokens carry Stannp's numbers: 9 x 6 trim, 0.12 in bleed, 8.75 x 5.75 in safe zone, 4.13 x 2.93 in address box", () => {
    const g = tokens.geometry;
    expect([g.trimW, g.trimH]).toEqual([9 * 72, 6 * 72]);
    expect(g.bleed).toBeCloseTo(0.12 * 72, 10);
    expect(g.safeInset).toBeCloseTo(((9 - 8.75) / 2) * 72, 10);
    expect(g.safeInset).toBeCloseTo(((6 - 5.75) / 2) * 72, 10);
    const z = tokens.noArtZones.back;
    expect(z.map((x) => x.name)).toEqual(["stannpAddressAndIndicia"]);
    const r = z[0]!.rect;
    // From the FILE's right and bottom edges (the file is the trim plus the bleed on each side).
    expect(r.x).toBeCloseTo(9 * 72 + 0.12 * 72 - 4.13 * 72, 9);
    expect(r.y).toBeCloseTo(6 * 72 + 0.12 * 72 - 2.93 * 72, 9);
    expect(r.x + r.w).toBeCloseTo(648, 9);
    expect(r.y + r.h).toBeCloseTo(432, 9);
  });

  it("in every published entry: each non-bleed layer inside the safe inset, each bleed layer inside the trim, nothing on the back's zones (read directly)", () => {
    const g = tokens.geometry, s = g.safeInset;
    const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    let n = 0;
    for (const e of schema1(disk().designs)) { // schema 1 (A-D); schema 2 (strokes, rings) in tests/15 with rectOf
      const zones = tokensOf(e).noArtZones.back.map((z) => z.rect); // each entry against ITS OWN tokens' zones (v2 adds the USPS strip)
      for (const [side, layers] of [["front", e.front.layers], ["back", e.back.layers]] as const)
        for (const l of layers) {
          const r = rectOf(l);
          const bleed = "bleed" in l && l.bleed;
          const [lo, hiX, hiY] = bleed ? [0, g.trimW, g.trimH] : [s, g.trimW - s, g.trimH - s];
          expect(r.x >= lo && r.y >= lo && r.x + r.w <= hiX && r.y + r.h <= hiY, `${e.id} ${side} ${l.id}`).toBe(true);
          if (side === "back") for (const z of zones) expect(hit(r, z), `${e.id} back ${l.id} on a no-art zone`).toBe(false);
          n++;
        }
    }
    expect(n).toBeGreaterThan(40);
  });

  it("refuses a headline that starts inside the safe inset's margin", () => {
    const e = entryFromDisk("A");
    const h = layerOf(e, "headline") as { rect: Rect };
    h.rect = { ...h.rect, x: 8 };
    expect(found(e, "outside_safe")).toEqual(["A@1 front headline"]);
  });

  it("refuses a bleed layer whose rect leaves the trim", () => {
    const e = entryFromDisk("D");
    const bg = layerOf(e, "background") as { rect: Rect };
    bg.rect = { ...bg.rect, w: 660 };
    expect(found(e, "outside_trim")).toEqual(["D@1 front background"]);
  });

  it("refuses a back layer on Stannp's address and indicia zone", () => {
    const e = entryFromDisk("B");
    const n = layerOf(e, "note") as { rect: Rect };
    n.rect = { ...n.rect, w: 400 };
    expect(found(e, "in_no_art_zone")).toEqual(["B@1 back note"]);
  });

  it("a front layer may use that area (the zones are the message side's)", () => {
    expect(found(entryFromDisk("C"), "in_no_art_zone")).toEqual([]);
  });
});
