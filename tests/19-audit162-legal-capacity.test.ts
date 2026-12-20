// AUDIT 162 P3 (KA 1524 ruling 1: HA-4193 + HA-4196, one cause). A valid request always prints a complete card, and an E-J legal
// block holds whatever A@2's holds: the same worst-case words at 6 pt, licence and NMLS included. So E@2-J@2's legal box holds at
// least A@2's line capacity at 6 pt (A@2: 86 pt at line height 1.3 = 11 lines; E@1-J@1: 65 or 75 pt at 1.2 = 9 or 10 lines).
// It grows DOWN into the free bottom-left space, and the photo credit under it moves down to the safe inset; only I needs room
// above: its band group (band, QR tile and code, CTA lead and CTA), whose tile ended at y 330, moves up 2 pt (the signature above
// keeps 1 pt). Nothing else moves. E@1-J@1 stay published (old pins resolve and print), retired from
// the picker as A@1-D@1 were. The measure is Report-Engine's last step for words that are never cut (fit_fixed): at 6 pt, as
// many lines as the box's height holds, a word wider than the box broken at a character.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isSelectable, validateEntry } from "../src/index.js";
import { unitsOf } from "../src/fit.js";
import type { DesignEntry, Fonts, Layer, QrLayer, Rect, TextLayer } from "../src/types.js";
import { disk, readJson, ROOT } from "./helpers.js";

const V2 = ["E", "F", "G", "H", "I", "J"];
const entry = (id: string, v: number): DesignEntry => disk().designs.find((d) => d.id === id && d.version === v)!;
const layer = (e: DesignEntry, id: string) => e.back.layers.find((l) => l.id === id) as TextLayer;
const fontsOf = (e: DesignEntry): Fonts => disk().fontSets[disk().tokenSets[e.cardTokens]!.fontsVersion]!;
const capacity = (l: TextLayer) => Math.floor(l.rect.h / (6 * l.lineHeight) + 1e-9);
const bottom = (r: Rect) => r.y + r.h;
const rectOf = (l: Layer): Rect => (l as { rect: Rect }).rect;
const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
type FixtureEntry = { request: string; derivedLicense?: string; sentence: string; linesAt6: number; rePrints: { design: string; sentence: string; lines: number; pt: number; filledToLineEnds: boolean } };
type Fixture = { count: number; entries: Record<string, FixtureEntry>; provenance: Record<string, string> & { requestFiles: Record<string, { sha256: string; source: string }> }; texts: Record<string, string> };
const FIXTURE_PATH = "tests/fixtures/audit162/legal-texts.json";
const FIXTURE = readJson<Fixture>(FIXTURE_PATH);
const TEXTS = FIXTURE.texts;
// AUDIT 163 HA-4209: the texts are what Report-Engine builds for the auditor's requests, written by regen-legal-texts.py beside the
// fixture. Two inputs for E: E-overflow (10 lines at 6 pt with or without its licence) and E-license (10 with, 9 without).
const E_OVERFLOW = "e-agent-ha4065-sa84121ab", E_LICENSE = "e-license-sa84121ab", WITHOUT = "-without-licence";
// the auditor's own AUDIT 162 P3 requests, copied byte for byte from Audits/home-insight/work/audit162-phase3-evidence/ (AUDIT 168
// HA-4287: the sha256 the auditor gives for each)
const ORIGINALS: Record<string, string> = {
  "E-license.json": "2cb71d95fe319ac40e2f1f6a519b7635256d2a35fd4ff7ae0fb79b6a2fe077eb",
  "E-overflow.json": "1848cb3d52189631c965e46c87fd2011429760cf091807e7277122fe9d0cedb7",
  "G-overflow.json": "0ef5bd2a2395292fb68eeacb1f59b1116e12e32bb1a3ec90f6d47e3357280fdb",
};
const REQUESTS_DIR = join(ROOT, "tests/fixtures/audit162/requests");
// E-license's other three licences (AUDIT 162 P3 report line 33), derived by the generator from E-license.json: key -> licence
const E_LICENSE_VARIANTS: Record<string, string> = { "e-license-sa84121": "SA-84121", "e-license-84121": "84121", "e-license-sa98765ab": "SA-98765-AB" };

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
    expect(Object.fromEntries(Object.entries(TEXTS).map(([k, t]) => [k, linesAt6(a, t, fontsOf(entry("A", 2))) <= 11]))).toEqual({
      [E_OVERFLOW]: true, [E_OVERFLOW + WITHOUT]: true, [E_LICENSE]: true, [E_LICENSE + WITHOUT]: true, "g-cobrand-80w": true,
      ...Object.fromEntries(Object.keys(E_LICENSE_VARIANTS).map((k) => [k, true])),
    });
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

  it("HA-4209: the fixture says where each text came from (Report-Engine commit, functions, command, request) and how many it holds", () => {
    const keys = Object.keys(TEXTS).sort();
    expect([FIXTURE.count, keys.length]).toEqual([8, 8]);
    expect(Object.keys(FIXTURE.entries).sort()).toEqual(keys);
    expect(FIXTURE.provenance.reCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(FIXTURE.provenance.command).toContain("tests/fixtures/audit162/regen-legal-texts.py");
    expect(FIXTURE.provenance.reFunctions).toContain("_legal_text_without_licence");
    // the requests are the auditor's own files, each pinned by its sha256 and its source (AUDIT 168 HA-4287)
    expect(readdirSync(REQUESTS_DIR).sort()).toEqual(Object.keys(ORIGINALS).sort());
    for (const [f, sha] of Object.entries(ORIGINALS)) {
      expect([f, createHash("sha256").update(readFileSync(join(REQUESTS_DIR, f))).digest("hex")]).toEqual([f, sha]);
      expect([f, FIXTURE.provenance.requestFiles[f]!.sha256]).toEqual([f, sha]);
      expect([f, FIXTURE.provenance.requestFiles[f]!.source]).toEqual([f, `ChatGPT Project Folders/Audits/home-insight/work/audit162-phase3-evidence/${f}`]);
    }
    expect(Object.keys(FIXTURE.provenance.requestFiles).sort()).toEqual(Object.keys(ORIGINALS).sort());
    expect(JSON.stringify(FIXTURE.provenance)).not.toMatch(/not retained|rebuil/i);
    expect(existsSync(join(ROOT, "tests/fixtures/audit162/rebuild-requests.py"))).toBe(false);
    expect(existsSync(join(ROOT, "tests/fixtures/audit162/regen-legal-texts.py"))).toBe(true);
    for (const k of keys) {
      const e = FIXTURE.entries[k]!;
      expect([k, Object.keys(ORIGINALS).includes(e.request), ["complete", "without licence"].includes(e.sentence)]).toEqual([k, true, true]);
      expect([k, Number.isInteger(e.linesAt6), Number.isInteger(e.rePrints.lines), typeof e.rePrints.filledToLineEnds]).toEqual([k, true, true, "boolean"]);
    }
    // each text's own request (the old fixture gave E-overflow's sentence to E-license too), and each shorter sentence is its own
    // request's complete sentence with the licence clause taken out, as Report-Engine's shorter try builds it
    expect(Object.fromEntries(keys.map((k) => [k, [FIXTURE.entries[k]!.request, FIXTURE.entries[k]!.sentence]]))).toEqual({
      [E_OVERFLOW]: ["E-overflow.json", "complete"], [E_OVERFLOW + WITHOUT]: ["E-overflow.json", "without licence"],
      [E_LICENSE]: ["E-license.json", "complete"], [E_LICENSE + WITHOUT]: ["E-license.json", "without licence"],
      "g-cobrand-80w": ["G-overflow.json", "complete"],
      "e-license-sa84121": ["E-license.json", "complete"], "e-license-84121": ["E-license.json", "complete"],
      "e-license-sa98765ab": ["E-license.json", "complete"],
    });
    // the three other licences are derived (labelled): E-license.json with only its licenseNumber changed; the rest name none
    expect(Object.fromEntries(keys.map((k) => [k, FIXTURE.entries[k]!.derivedLicense ?? null]))).toEqual(Object.fromEntries(keys.map((k) => [k, E_LICENSE_VARIANTS[k] ?? null])));
    // each other licence is E-license's sentence with only its licence changed
    for (const [k, lic] of Object.entries(E_LICENSE_VARIANTS)) expect([k, TEXTS[k]]).toEqual([k, TEXTS[E_LICENSE]!.replace(" License #SA-84121-AB.", ` License #${lic}.`)]);
    for (const k of [E_OVERFLOW, E_LICENSE]) {
      expect([k, TEXTS[k]!.split(" License #SA-84121-AB.").length]).toEqual([k, 2]);
      expect([k, TEXTS[k]!.replace(" License #SA-84121-AB.", "")]).toEqual([k, TEXTS[k + WITHOUT]]);
    }
  });

  it("HA-4209: each text's lines at 6 pt in A@2's measure are the ones Report-Engine's wrap gave (linesAt6), and the auditor's counts", () => {
    const a = layer(entry("A", 2), "legal"), f = fontsOf(entry("A", 2));
    expect(Object.fromEntries(Object.keys(TEXTS).map((k) => [k, linesAt6(a, TEXTS[k]!, f)]))).toEqual(Object.fromEntries(Object.keys(TEXTS).map((k) => [k, FIXTURE.entries[k]!.linesAt6])));
    expect(Object.fromEntries(Object.entries(FIXTURE.entries).map(([k, e]) => [k, e.linesAt6]))).toEqual({
      [E_OVERFLOW]: 10, [E_OVERFLOW + WITHOUT]: 10, [E_LICENSE]: 10, [E_LICENSE + WITHOUT]: 9, "g-cobrand-80w": 11,
      "e-license-sa84121": 10, "e-license-84121": 10, "e-license-sa98765ab": 10,
    });
  });

  it("HA-4209, the licence-loss input: on E@1 (9 lines) E-license fits a greedy wrap only without its licence, E-overflow not even so; RE now prints both complete, filled", () => {
    const l = layer(entry("E", 1), "legal"), f = fontsOf(entry("E", 1));
    expect(capacity(l)).toBe(9);
    expect([linesAt6(l, TEXTS[E_LICENSE]!, f) > 9, linesAt6(l, TEXTS[E_LICENSE + WITHOUT]!, f) <= 9]).toEqual([true, true]);
    expect([linesAt6(l, TEXTS[E_OVERFLOW]!, f) > 9, linesAt6(l, TEXTS[E_OVERFLOW + WITHOUT]!, f) > 9]).toEqual([true, true]);
    // what Report-Engine draws on E@1, recorded by the generator. At RE 8ad013b E-license printed without its licence (HA-4196: the
    // shorter sentence was tried before the filled one); since #62 fix 7 (AUDIT 164 HA-4255) the complete sentence is tried filled
    // first, so every one of the auditor's licences prints, filled to the line ends
    for (const k of [E_LICENSE, ...Object.keys(E_LICENSE_VARIANTS)]) expect([k, FIXTURE.entries[k]!.rePrints.sentence, FIXTURE.entries[k]!.rePrints.filledToLineEnds]).toEqual([k, "complete", true]);
    expect([FIXTURE.entries[E_OVERFLOW]!.rePrints.sentence, FIXTURE.entries[E_OVERFLOW]!.rePrints.filledToLineEnds]).toEqual(["complete", true]);
    // and on E@2 both fit with the licence (the box loop above holds every text to every E@2-J@2 box)
    const l2 = layer(entry("E", 2), "legal");
    expect([linesAt6(l2, TEXTS[E_LICENSE]!, fontsOf(entry("E", 2))) <= capacity(l2), linesAt6(l2, TEXTS[E_OVERFLOW]!, fontsOf(entry("E", 2))) <= capacity(l2)]).toEqual([true, true]);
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

  it("HA-4210: the README gives the mark's top and bottom as the catalogue has them (and the bottom is the legal box's)", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8").replace(/\s+/g, " ");
    const said = new Map<string, [number, number]>();
    for (const m of readme.matchAll(/\b[Oo]n ([A-J]@2(?:(?:-| and |, )[A-J]@2)*) its top is y ([\d.]+) and its bottom y ([\d.]+)/g)) {
      for (const part of m[1]!.split(/, | and /)) {
        const [from, to] = part.split("-").map((d) => d[0]!);
        for (let c = from!.charCodeAt(0); c <= (to ?? from!).charCodeAt(0); c++) {
          const id = String.fromCharCode(c);
          expect(said.has(id)).toBe(false);
          said.set(id, [Number(m[2]), Number(m[3])]);
        }
      }
    }
    expect([...said.keys()].sort()).toEqual(V2);
    for (const id of V2) {
      const e = entry(id, 2), m = rectOf(e.back.layers.find((l) => l.id === "equalHousing")!);
      expect([id, ...said.get(id)!]).toEqual([id, m.y, bottom(m)]);
      expect([id, bottom(m)]).toEqual([id, bottom(layer(e, "legal").rect)]);
    }
  });

  it("E@2-J@2 validate, the picker offered them in place of E@1-J@1 (until an @3 replaced them: tests/20), and E@1-J@1 still resolve (old pins print)", () => {
    for (const id of V2) {
      expect([id, validateEntry(entry(id, 2), disk().tokenSets[3]!, fontsOf(entry(id, 2)))]).toEqual([id, []]);
      expect([id, isSelectable(entry(id, 2)), isSelectable(entry(id, 1))]).toEqual([id, !disk().designs.some((d) => d.id === id && d.version === 3), false]);
      expect([id, disk().lock.entries[`${id}@1`] !== undefined, disk().lock.entries[`${id}@2`] !== undefined]).toEqual([id, true, true]);
    }
  });
});
