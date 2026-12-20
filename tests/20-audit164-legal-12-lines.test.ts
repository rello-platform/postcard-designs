// AUDIT 164 HA-4235 (KA 1547 ruling 1b) and HA-4256 (the corrected bound, Report-Engine #62 fix 7): an E-J legal block always
// holds the worst case from the font metrics. Report-Engine found it by sweeping: every free field at 79 of the widest character
// the field rules print (U+2030, 7.827 pt at 6 pt) + the widest letter they keep (U+0152, 6.708 pt), both NMLS at 10 of '8': a
// 2,853.612 pt co-brand sentence, 12 lines at 6 pt with Report-Engine's last try (every line filled to its width). The bound: each
// line but the last advances more than w - n_max - c, c what the ZIP rule takes back at its break; the worst c over every ZIP form
// in pairs and triples through the real fill is 17.805 pt, and a costly break in a free field nets <= 0 (-14.706 pt), so only the
// two NMLS count: (L - 1)(253 - 7.827) < 2,853.612 + 2 x 17.805, L = 12. 12 lines x 6 pt x 1.2 = 86.4 pt; E@2-J@2's boxes hold 11.
// So E@3-J@3 = E@2-J@2 with the legal box 87 pt tall and maxLines 12, its bottom where it was (the Equal Housing mark, whose bottom
// is the box's, stays); the room comes from above: E's band group up 7 pt; F, G and J take the free space under their logo (F's foot
// panel, the legal words' background, starts 3 pt higher so the box stays on it); H's QR group and signature up 2 pt and its note
// box 2 pt shorter (every note prints as before); I's band group and signature up 7.5 pt and its note box 90 -> 82.5 pt (KA 1547
// ruling 1, option b: at its 8.5 pt floor it holds its 6 lines, so every note prints complete). Nothing else moves; E@2-J@2 stay
// published (old pins resolve and print), retired from the picker.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkWords, isSelectable, validateEntry } from "../src/index.js";
import { countChars } from "../src/words.js";
import { fitTextWith, unitsOf } from "../src/fit.js";
import type { DesignEntry, Fonts, Layer, Rect, TextLayer } from "../src/types.js";
import { disk, readJson, ROOT } from "./helpers.js";

const V3 = ["E", "F", "G", "H", "I", "J"];
const entry = (id: string, v: number): DesignEntry | undefined => disk().designs.find((d) => d.id === id && d.version === v);
const must = (id: string, v: number): DesignEntry => entry(id, v)!;
const layer = (e: DesignEntry, id: string) => e.back.layers.find((l) => l.id === id) as TextLayer;
const fontsOf = (e: DesignEntry): Fonts => disk().fontSets[disk().tokenSets[e.cardTokens]!.fontsVersion]!;
const capacity = (l: TextLayer) => Math.floor(l.rect.h / (6 * l.lineHeight) + 1e-9);
const bottom = (r: Rect) => r.y + r.h;
type Worst = { bound: { breakCostPt: number; keptLetter: string; keptLetterPt: number; netMaxPt: number; widestPrinted: string; widestPrintedPt: number };
  count: number; entries: Record<string, { boundLines?: number; credentials?: number; face: string; fillAt6: number; request: string; widthAt6: number }>;
  provenance: Record<string, string>; texts: Record<string, string> };
const WORST = readJson<Worst>("tests/fixtures/audit164/worst-legal.json");
const MOVED: Record<string, { by: number; ids: string[] }> = {
  E: { by: 7, ids: ["band", "backQr", "backCtaLead", "backCta", "backCtaArrow"] },
  H: { by: 2, ids: ["backQr", "backCtaLead", "backCta", "backCtaArrow", "signature"] },
  I: { by: 7.5, ids: ["band", "backQr", "backCtaLead", "backCta", "backCtaArrow", "signature"] },
};

const widthAt6 = (l: TextLayer, fonts: Fonts, s: string) => {
  const face = fonts.fonts[l.font]!;
  return ((unitsOf(face.advances, s) ?? Infinity) * 6) / face.unitsPerEm;
};
/** The widest character the legal face prints, at 6 pt, from the catalogue's advances. */
const widestAt6 = (l: TextLayer, fonts: Fonts) => {
  const face = fonts.fonts[l.font]!;
  return (Math.max(...Object.values(face.advances as Record<string, number>)) * 6) / face.unitsPerEm;
};
/** Report-Engine's bound (fix 7 `legal_lines_bound`): (L - 1)(w - n_max) < T + credentials x the worst break cost. */
const boundLines = (l: TextLayer, fonts: Fonts, text: string, credentials: number) =>
  Math.ceil((widthAt6(l, fonts, text) + credentials * WORST.bound.breakCostPt) / (l.rect.w - widestAt6(l, fonts)) - 1e-9);

/** A layer with its rect (and a QR tile's, a stroke's points) `by` pt higher. */
function raised(l: Layer, by: number): Layer {
  const c = structuredClone(l) as Layer & { rect?: Rect; tile?: { rect: Rect }; start?: number[]; segments?: number[][] };
  if (c.rect) c.rect = { ...c.rect, y: c.rect.y - by };
  if (c.tile) c.tile.rect = { ...c.tile.rect, y: c.tile.rect.y - by };
  if (c.start) c.start = [c.start[0]!, c.start[1]! - by];
  if (c.segments) c.segments = c.segments.map((s) => [s[0]!, s[1]! - by]);
  return c;
}

describe("AUDIT 164 HA-4235: E@3-J@3's legal box holds the worst case from the metrics (12 lines at 6 pt)", () => {
  it("the fixture says where its texts came from (Report-Engine commit, functions, command, requests) and how many it holds", () => {
    expect([WORST.count, Object.keys(WORST.texts).sort()]).toEqual([2, ["etight", "worst-cobrand"]]);
    for (const k of ["command", "measure", "reCommit", "reFunctions", "requests"]) expect([k, (WORST.provenance[k] ?? "").length > 10]).toEqual([k, true]);
    expect(WORST.provenance.reCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(Object.keys(WORST.entries).sort()).toEqual(Object.keys(WORST.texts).sort());
  });

  it("the worst text (Report-Engine's sweeps): 316 x U+2030 + 4 x U+0152, 2,853.612 pt; RE's last try 12 lines; the break cost, net and bound RE derived", () => {
    const t = WORST.texts["worst-cobrand"]!;
    expect([[...t].filter((c) => c === "\u2030").length, [...t].filter((c) => c === "\u0152").length]).toEqual([316, 4]);
    expect(t.split("NMLS #8888888888.").length).toBe(3);
    expect(WORST.bound).toEqual({ breakCostPt: 17.805, keptLetter: "U+0152", keptLetterPt: 6.708, netMaxPt: -14.706, widestPrinted: "U+2030", widestPrintedPt: 7.827 });
    expect(WORST.entries["worst-cobrand"]).toMatchObject({ boundLines: 12, credentials: 2, face: "PublicSans-Regular", fillAt6: 12, widthAt6: 2853.612 });
    expect(WORST.entries["etight"]).toMatchObject({ face: "PublicSans-Regular", fillAt6: 12 });
    expect(WORST.bound.netMaxPt < 0).toBe(true);  // a costly break in a free field never adds a line: the bound counts only credentials
  });

  it("the catalogue's advances give Report-Engine's widths and its bound (12), and 12 > E@2-J@2's 11: why the box grows", () => {
    for (const id of V3) {
      const e = must(id, 2), l = layer(e, "legal"), f = fontsOf(e);
      expect([id, Number(widthAt6(l, f, WORST.texts["worst-cobrand"]!).toFixed(3)), Number(widestAt6(l, f).toFixed(3))]).toEqual([id, 2853.612, WORST.bound.widestPrintedPt]);
      expect([id, Number(widthAt6(l, f, "\u0152").toFixed(3))]).toEqual([id, WORST.bound.keptLetterPt]);
      expect([id, boundLines(l, f, WORST.texts["worst-cobrand"]!, 2), WORST.entries["worst-cobrand"]!.boundLines, capacity(l)]).toEqual([id, 12, 12, 11]);
    }
  });

  it("each E@3-J@3 legal box: 87 pt, 12 lines at 6 pt (maxLines 12), x, width, line height and valign kept, bottom where @2's was; it holds the bound and both texts", () => {
    for (const id of V3) {
      const l3 = layer(must(id, 3), "legal"), l2 = layer(must(id, 2), "legal"), f3 = fontsOf(must(id, 3));
      expect([id, l3.rect.h >= 86.4, capacity(l3), l3.maxLines]).toEqual([id, true, 12, 12]);
      expect([id, l3.rect.x, l3.rect.w, l3.lineHeight, l3.valign, bottom(l3.rect)]).toEqual([id, l2.rect.x, l2.rect.w, l2.lineHeight, l2.valign, bottom(l2.rect)]);
      expect([id, boundLines(l3, f3, WORST.texts["worst-cobrand"]!, 2) <= capacity(l3)]).toEqual([id, true]);
      for (const k of Object.keys(WORST.texts)) expect([id, k, WORST.entries[k]!.fillAt6 <= capacity(l3)]).toEqual([id, k, true]);
    }
  });

  it("nothing else moves: every other layer, colour set, default and the front are @2's (E's band group 7 pt up, F's foot panel 3 pt taller, H's QR group and signature 2 pt up, H's note box 2 pt shorter)", () => {
    for (const id of V3) {
      const e3 = must(id, 3), e2 = must(id, 2);
      const { back: b3, version: v3, ...rest3 } = e3;
      const { back: b2, version: v2, ...rest2 } = e2;
      expect([id, v3, v2]).toEqual([id, 3, 2]);
      expect(rest3).toEqual(rest2);
      expect({ ...b3, layers: [] }).toEqual({ ...b2, layers: [] });
      expect(b3.layers.map((l) => l.id)).toEqual(b2.layers.map((l) => l.id));
      const m = MOVED[id];
      for (const [i, l3] of b3.layers.entries()) {
        const l2 = b2.layers[i]!;
        if (l3.id === "legal") continue;
        if (id === "H" && l3.id === "note") { expect(l3).toEqual({ ...l2, rect: { ...(l2 as TextLayer).rect, h: 80 } }); continue; }
        if (id === "I" && l3.id === "note") { expect(l3).toEqual({ ...l2, rect: { ...(l2 as TextLayer).rect, h: 82.5 } }); continue; }
        if (id === "F" && l3.id === "panelFoot") {  // the legal words' background starts 3 pt higher, its bottom unchanged
          const r2 = (l2 as Layer & { rect: Rect }).rect;
          expect(l3).toEqual({ ...l2, rect: { ...r2, y: r2.y - 3, h: r2.h + 3 } });
          expect(bottom((l3 as Layer & { rect: Rect }).rect) >= bottom(layer(e3, "legal").rect) && (l3 as Layer & { rect: Rect }).rect.y <= layer(e3, "legal").rect.y).toBe(true);
          continue;
        }
        expect([id, l3.id, l3]).toEqual([id, l3.id, m && m.ids.includes(l3.id) ? raised(l2, m.by) : l2]);
      }
    }
  });

  it("H's note box: 2 pt shorter, and at every size it may print the lines it holds are those of @2 (maxLines caps them): every note prints as before", () => {
    const n3 = layer(must("H", 3), "note"), n2 = layer(must("H", 2), "note");
    expect([n2.rect.h, n3.rect.h, n3.maxLines]).toEqual([82, 80, 5]);
    for (let pt = n3.maxPt; pt >= n3.minPt - 1e-9; pt -= 0.5) {
      const holds = (n: TextLayer) => Math.min(n.maxLines, Math.floor(n.rect.h / (pt * n.lineHeight) + 1e-9));
      expect([pt, holds(n3)]).toEqual([pt, holds(n2)]);
    }
    expect(n3.maxLines * n3.maxPt * n3.lineHeight <= n3.rect.h).toBe(true);
  });

  it("I's note box (KA 1547 ruling 1, option b): 90 -> 82.5 pt, its floor 8.5 pt unchanged; at the floor it holds its 6 lines, so every note that printed on I@2 prints complete on I@3", () => {
    const n3 = layer(must("I", 3), "note"), n2 = layer(must("I", 2), "note");
    // the fit first (a box shrunk past it fails here, not only on the pinned numbers at the end)
    const f = fontsOf(must("I", 3));
    // the case the ruling names: a 6-line note that fit @2 at 9.5 pt. AUDIT 168 HA-4288: a note a sender can send (at most the
    // note's 320 characters, checkWords accepts it): 21 x "neighbourhood", 293 characters, the auditor's
    const six = Array(21).fill("neighbourhood").join(" ");
    expect([countChars(six), countChars(six) <= layer(must("I", 3), "note").maxChars!, checkWords(must("I", 3), "note", six).ok, checkWords(must("I", 2), "note", six).ok]).toEqual([293, true, true, true]);
    const got2 = fitTextWith(n2, six, f), got3 = fitTextWith(n3, six, f);
    expect([got2.fits, got2.pt, got2.lines.length]).toEqual([true, 9.5, 6]);
    expect([got3.fits, got3.pt, got3.lines.join(" ")]).toEqual([true, 8.5, six]);  // complete, at the floor
    // and every note @2 prints, @3 prints complete: 400 distinct notes a sender can send (checkWords accepts each), of mixed word
    // widths and lengths, from a seeded generator (AUDIT 168 HA-4288: the old seeds repeated every 80); each that fits @2 fits @3
    const pool = ["a", "is", "home", "your", "street", "Wellington", "neighbourhood", "WWWWW", "\u00e9t\u00e9", "1,250,000", "Mmm", "il"];
    let x = 1;
    const rnd = (m: number) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % m; };
    const notes = new Set<string>();
    while (notes.size < 400) {
      const t = Array.from({ length: 1 + rnd(60) }, () => pool[rnd(pool.length)]!).join(" ");
      if (checkWords(must("I", 3), "note", t).ok) notes.add(t);
    }
    let fitted2 = 0, smaller = 0, lost = 0;
    for (const t of notes) {
      const a = fitTextWith(n2, t, f);
      if (!a.fits) continue;
      fitted2++;
      const b = fitTextWith(n3, t, f);
      if (!b.fits || b.lines.join(" ") !== t || b.pt! < n3.minPt) lost++;
      else if (b.pt! < a.pt!) smaller++;
    }
    expect([notes.size, fitted2 > 200, smaller > 10, lost]).toEqual([400, true, true, 0]);
    // the cost, measured: at 9-9.5 pt @2 held 6 lines, @3 holds 5; at 8.5 both hold 6 (6 x 8.5 x 1.55 = 79.05 <= 82.5)
    const holds = (n: TextLayer, pt: number) => Math.min(n.maxLines, Math.floor(n.rect.h / (pt * n.lineHeight) + 1e-9));
    expect([10.5, 10, 9.5, 9, 8.5].map((pt) => [pt, holds(n2, pt), holds(n3, pt)])).toEqual([[10.5, 5, 5], [10, 5, 5], [9.5, 6, 5], [9, 6, 5], [8.5, 6, 6]]);
    expect([n3.minPt, n2.minPt]).toEqual([8.5, 8.5]);  // 8.5 pt is the note's own floor, on @2 and @3
    expect([n2.rect.h, n3.rect.h, n3.maxLines, n3.minPt, n3.maxPt, n3.lineHeight]).toEqual([90, 82.5, 6, 8.5, 10.5, 1.55]);
  });

  it("E@3-J@3 validate (no-art zones, the USPS strip, the safe inset, QR cover, contrast), the picker offers them in place of E@2-J@2, and E@2-J@2 still resolve", () => {
    for (const id of V3) {
      expect([id, validateEntry(must(id, 3), disk().tokenSets[3]!, fontsOf(must(id, 3)))]).toEqual([id, []]);
      expect([id, isSelectable(must(id, 3)), isSelectable(must(id, 2)), isSelectable(must(id, 1))]).toEqual([id, true, false, false]);
    }
  });
});

describe("the README says the @3 boxes and the mark as the catalogue has them", () => {
  it("each @3 row gives the @2 and @3 legal box (y, h); the mark's top and bottom are the catalogue's (its bottom is the legal box's)", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    for (const id of V3) {
      const row = readme.split("\n").find((r) => r.startsWith(`| ${id} | y `))!;
      const [y2, h2, y3, h3] = [...row.matchAll(/y ([\d.]+) h ([\d.]+)/g)].flatMap((m) => [Number(m[1]), Number(m[2])]);
      const l2 = layer(must(id, 2), "legal").rect, l3 = layer(must(id, 3), "legal").rect;
      expect([id, y2, h2, y3, h3]).toEqual([id, l2.y, l2.h, l3.y, l3.h]);
    }
    const flat = readme.replace(/\s+/g, " ");
    const m = flat.match(/On E@3-H@3 and J@3 its top is y (\d+(?:\.\d+)?) and its bottom y (\d+(?:\.\d+)?); on I@3 its top is y (\d+(?:\.\d+)?) and its bottom y (\d+(?:\.\d+)?)/)!;
    for (const id of V3) {
      const mark = (must(id, 3).back.layers.find((l) => l.id === "equalHousing") as Layer & { rect: Rect }).rect;
      const [top, bot] = id === "I" ? [m[3], m[4]] : [m[1], m[2]];
      expect([id, Number(top), Number(bot)]).toEqual([id, mark.y, bottom(mark)]);
      expect([id, bottom(mark)]).toEqual([id, bottom(layer(must(id, 3), "legal").rect)]);
    }
  });
});
