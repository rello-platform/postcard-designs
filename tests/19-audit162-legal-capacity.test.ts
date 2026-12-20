// AUDIT 162 P3 (KA 1524 ruling 1: HA-4193 + HA-4196, one cause). A valid request always prints a complete card, and an E-J legal
// block holds whatever A@2's holds: the same worst-case words at 6 pt, licence and NMLS included. So E@2-J@2's legal box holds at
// least A@2's line capacity at 6 pt (A@2: 86 pt at line height 1.3 = 11 lines; E@1-J@1: 65 or 75 pt at 1.2 = 9 or 10 lines).
// It grows DOWN into the free bottom-left space, and the photo credit under it moves down to the safe inset; only I needs room
// above: its band group (band, QR tile and code, CTA lead and CTA), whose tile ended at y 330, moves up 2 pt (the signature above
// keeps 1 pt). Nothing else moves. E@1-J@1 stay published (old pins resolve and print), retired from
// the picker as A@1-D@1 were. The measure is Report-Engine's last step for words that are never cut (fit_fixed): at 6 pt, as
// many lines as the box's height holds, a word wider than the box broken at a character.
import { describe, expect, it } from "vitest";
import { isSelectable, validateEntry } from "../src/index.js";
import { unitsOf } from "../src/fit.js";
import type { DesignEntry, Fonts, Layer, QrLayer, Rect, TextLayer } from "../src/types.js";
import { disk, readJson } from "./helpers.js";

const V2 = ["E", "F", "G", "H", "I", "J"];
const entry = (id: string, v: number): DesignEntry => disk().designs.find((d) => d.id === id && d.version === v)!;
const layer = (e: DesignEntry, id: string) => e.back.layers.find((l) => l.id === id) as TextLayer;
const fontsOf = (e: DesignEntry): Fonts => disk().fontSets[disk().tokenSets[e.cardTokens]!.fontsVersion]!;
const capacity = (l: TextLayer) => Math.floor(l.rect.h / (6 * l.lineHeight) + 1e-9);
const bottom = (r: Rect) => r.y + r.h;
const rectOf = (l: Layer): Rect => (l as { rect: Rect }).rect;
const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const TEXTS = readJson<{ texts: Record<string, string> }>("tests/fixtures/audit162/legal-texts.json").texts;

/** Lines `text` takes at 6 pt in `l` (greedy by the catalogue's advances; a word wider than the box breaks at a character). */
function linesAt6(l: TextLayer, text: string, fonts: Fonts): number {
  const face = fonts.fonts[l.font]!;
  const w = (s: string) => (unitsOf(face.advances, s) ?? Infinity) * 6 / face.unitsPerEm;
  const space = w(" ");
  let lines = 0, used = -1;
  for (const word of text.split(" ")) {
    let rest = word;
    while (rest !== "") {
      const ww = w(rest);
      if (used >= 0 && used + space + ww <= l.rect.w) { used += space + ww; rest = ""; continue; }
      if (ww <= l.rect.w) { lines++; used = ww; rest = ""; continue; }
      let n = 1;  // the longest head that fits a line of its own
      while (n < rest.length && w(rest.slice(0, n + 1)) <= l.rect.w) n++;
      lines++; used = w(rest.slice(0, n)); rest = rest.slice(n);
      if (rest !== "") used = l.rect.w;  // the next piece starts a line
    }
  }
  return lines;
}

describe("AUDIT 162 HA-4193/4196: E@2-J@2's legal box holds what A@2's holds", () => {
  it("every character of both texts has an advance in its face (the measure counts real widths)", () => {
    for (const id of V2) for (const t of Object.values(TEXTS)) expect(unitsOf(fontsOf(entry(id, 2)).fonts[layer(entry(id, 2), "legal").font]!.advances, t.replaceAll(" ", ""))).not.toBeNull();
  });

  it("A@2's capacity is 11 lines at 6 pt, and each text needs at most that there", () => {
    const a = layer(entry("A", 2), "legal");
    expect(capacity(a)).toBe(11);
    expect(Object.fromEntries(Object.entries(TEXTS).map(([k, t]) => [k, linesAt6(a, t, fontsOf(entry("A", 2))) <= 11]))).toEqual({ "e-agent-ha4065-sa84121ab": true, "g-cobrand-80w": true });
    expect(linesAt6(a, TEXTS["g-cobrand-80w"]!, fontsOf(entry("A", 2)))).toBe(11);  // the full co-brand takes all of it
  });

  it("each E@2-J@2 legal box: at least A@2's 11 lines at 6 pt (and maxLines says so), and both texts fit", () => {
    const want = capacity(layer(entry("A", 2), "legal"));
    for (const id of V2) {
      const l = layer(entry(id, 2), "legal");
      expect([id, capacity(l) >= want, l.maxLines >= want]).toEqual([id, true, true]);
      for (const [k, t] of Object.entries(TEXTS)) expect([id, k, linesAt6(l, t, fontsOf(entry(id, 2))) <= capacity(l)]).toEqual([id, k, true]);
    }
  });

  it("the defect it fixes: at E@1-J@1's height the full co-brand does not fit (9 or 10 lines)", () => {
    for (const id of V2) {
      const l = layer(entry(id, 1), "legal");
      expect([id, capacity(l) < linesAt6(l, TEXTS["g-cobrand-80w"]!, fontsOf(entry(id, 1)))]).toEqual([id, true]);
    }
  });

  it("it grows down: the box keeps its x, width, line height and valign, ends at y 407 (I: 407.5); the credit sits under it at the inset", () => {
    const g = disk().tokenSets[3]!.geometry;
    for (const id of V2) {
      const [o, n] = [layer(entry(id, 1), "legal"), layer(entry(id, 2), "legal")];
      const [oc, nc] = [layer(entry(id, 1), "credit"), layer(entry(id, 2), "credit")];
      expect([id, n.rect.x, n.rect.w, n.lineHeight, n.valign, bottom(n.rect)]).toEqual([id, o.rect.x, o.rect.w, o.lineHeight, o.valign, id === "I" ? 407.5 : 407]);
      expect([id, n.rect.y <= o.rect.y, o.rect.y - n.rect.y <= 5, bottom(n.rect) <= nc.rect.y]).toEqual([id, true, true, true]);
      expect([id, nc.rect.x, nc.rect.w, nc.rect.h, nc.rect.y, bottom(nc.rect)]).toEqual([id, oc.rect.x, oc.rect.w, oc.rect.h, 408, g.trimH - g.safeInset]);
      for (const z of disk().tokenSets[3]!.noArtZones.back) expect([id, z.name, intersects(n.rect, z.rect), intersects(nc.rect, z.rect)]).toEqual([id, z.name, false, false]);
    }
  });

  it("nothing else moves: every other layer, colour set, default and the front are those of @1 (I's band group 2 pt up; the mark: next test)", () => {
    const GROUP = ["band", "backQr", "backCtaLead", "backCta"];
    const up = (r: Rect): Rect => ({ ...r, y: r.y - 2 });
    const up2 = (l: Layer): Layer => (l.type === "qr" ? { ...l, rect: up(l.rect), tile: { ...l.tile, rect: up(l.tile.rect) } } : { ...l, rect: up(rectOf(l)) } as Layer);
    for (const id of V2) {
      const [o, n] = [entry(id, 1), entry(id, 2)];
      const strip = (e: DesignEntry, lift: boolean) => ({ ...e, version: 0, back: { ...e.back, layers: e.back.layers.filter((l) => !["legal", "credit", "equalHousing"].includes(l.id)).map((l) => (lift && id === "I" && GROUP.includes(l.id) ? up2(l) : l)) } });
      expect([id, JSON.stringify(strip(n, false))]).toEqual([id, JSON.stringify(strip(o, true))]);
      if (id === "I") {
        expect([bottom((n.back.layers.find((l) => l.id === "backQr") as QrLayer).tile.rect), layer(n, "legal").rect.y, bottom(layer(n, "signature").rect), layer(n, "band").rect.y]).toEqual([328, 328, 237, 238]);
      }
      for (const k of ["font", "colour", "maxPt", "minPt", "slot", "template"] as const) {
        for (const lid of ["legal", "credit"]) expect([id, lid, k, (layer(n, lid) as unknown as Record<string, unknown>)[k]]).toEqual([id, lid, k, (layer(o, lid) as unknown as Record<string, unknown>)[k]]);
      }
    }
  });

  it("the Equal Housing mark lines up with the last legal line, as on @1: its bottom is the legal box's bottom (KA 1524 08:25Z)", () => {
    const g = disk().tokenSets[3]!.geometry;
    for (const id of V2) {
      for (const v of [1, 2]) {
        const e = entry(id, v), m = e.back.layers.find((l) => l.id === "equalHousing")!, l = layer(e, "legal");
        // the legal words sit at the box's bottom (valign bottom), so the last line ends where the mark ends
        expect([id, v, l.valign, bottom(rectOf(m))]).toEqual([id, v, "bottom", bottom(l.rect)]);
        expect([id, v, rectOf(m).x, rectOf(m).w, rectOf(m).h]).toEqual([id, v, 30, 16, 16]);
        expect([id, v, bottom(rectOf(m)) <= g.trimH - g.safeInset, rectOf(m).x + rectOf(m).w < l.rect.x]).toEqual([id, v, true, true]);
        for (const z of disk().tokenSets[3]!.noArtZones.back) expect([id, v, z.name, intersects(rectOf(m), z.rect)]).toEqual([id, v, z.name, false]);
      }
    }
  });

  it("E@2-J@2 validate, the picker offers them in place of E@1-J@1, and E@1-J@1 still resolve (old pins print)", () => {
    for (const id of V2) {
      expect([id, validateEntry(entry(id, 2), disk().tokenSets[3]!, fontsOf(entry(id, 2)))]).toEqual([id, []]);
      expect([id, isSelectable(entry(id, 2)), isSelectable(entry(id, 1))]).toEqual([id, true, false]);
      expect([id, disk().lock.entries[`${id}@1`] !== undefined, disk().lock.entries[`${id}@2`] !== undefined]).toEqual([id, true, true]);
    }
  });
});
