// Catalogue v2 (RE-36 U-10, KA 1494 rulings 1-3): the six approved designs E Ridgeline, F Daylight, G Almanac, H Keystone,
// I Open Door and J Hello, drawn with tokens v3 (entry schema 2) and fonts v2. Read directly from the files on disk where a
// rule can be, so a validator bug cannot hide a bad entry; A-D are proved unchanged against the v0.2.0 release itself.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CARD_TYPES,
  DATA_CHART,
  DATA_IMAGE,
  DATA_TEXT,
  LEGAL_MAX_CHARS,
  canonicalJson,
  checkWords,
  contrastRatio,
  fitText,
  layoutPoints,
  loadCatalogue,
  printedWords,
  rectOf,
  sha256Hex,
  validateEntry,
  wordFields,
} from "../src/index.js";
import type { DataSlot, DesignEntry, Fonts, Layer, Rect, Tokens } from "../src/types.js";
import { codes, disk, fontsOf, readJson, ROOT, tokensOf } from "./helpers.js";

const V2 = ["E", "F", "G", "H", "I", "J"] as const;
const V3: readonly string[] = ["E", "F", "G", "H", "J"];  // v0.5.0 (tests/20): I@3 waits on the KA
const v3 = () => disk().designs.filter((d) => d.cardTokens === 3);
const one = (id: string) => v3().find((d) => d.id === id)!;
const all = (e: DesignEntry): Array<["front" | "back", Layer]> => [...e.front.layers.map((l) => ["front", l] as ["front", Layer]), ...e.back.layers.map((l) => ["back", l] as ["back", Layer])];
const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const worst = (n: number) => { const s = "Mmm wow ".repeat(Math.ceil(n / 8) + 1).slice(0, n); return s.endsWith(" ") ? s.slice(0, -1) + "M" : s; };
const LONG = { firstName: "Testfirstabcdefghijklmno", street: "14820 W Sample Ridge Mountain View Dr Unit 12000", zip: "84121" };
const SLOTS: DataSlot[] = [...DATA_TEXT, ...DATA_IMAGE, ...DATA_CHART];
const slotOfLayer = (l: Layer): DataSlot | undefined => ("data" in l && typeof l.data === "string" ? (l.data as DataSlot) : undefined);
const onlyWithOf = (l: Layer): DataSlot | undefined => ("onlyWith" in l ? (l.onlyWith as DataSlot | undefined) : undefined);

describe("catalogue v2: tokens v3 and fonts v2 (KA 1494 ruling 1)", () => {
  it("tokens v3 is tokens v2 with cardTokens 3, fontsVersion 2, entrySchema 2 and the capitals map, and nothing else", () => {
    const { tokenSets } = disk();
    const v2 = tokenSets[2]!, t3 = tokenSets[3]!;
    expect([t3.cardTokens, t3.fontsVersion, t3.entrySchema]).toEqual([3, 2, 2]);
    expect(t3.type.upperMap).toEqual([[97, 122, 65], [224, 246, 192], [248, 254, 216]]);
    const strip = (t: Tokens) => {
      const c = JSON.parse(JSON.stringify(t)) as Record<string, unknown> & { type: Record<string, unknown> };
      for (const k of ["cardTokens", "fontsVersion", "entrySchema"]) delete c[k];
      delete c.type.upperMap;
      delete c.type.upperSource;
      return c;
    };
    expect(strip(t3)).toEqual(strip(v2));
    // v1 and v2 keep their own numbers (published: never changed)
    expect([tokenSets[1]!.fontsVersion, v2.fontsVersion, tokenSets[1]!.entrySchema, v2.entrySchema]).toEqual([1, 1, undefined, undefined]);
  });

  it("the capitals map is Unicode's own upper case for every code point it names, and leaves no other code point of Latin-1 changed in fonts v2", () => {
    const m = disk().tokenSets[3]!.type.upperMap!;
    for (const [lo, hi, to] of m) for (let c = lo; c <= hi; c++) expect(String.fromCodePoint(c).toUpperCase(), c.toString(16)).toBe(String.fromCodePoint(to + c - lo));
    // the Latin-1 letters it leaves as typed have no single-letter capital (ß -> SS, µ -> Μ, ÿ -> Ÿ outside Latin-1, ÷ is no letter)
    const left = [0xdf, 0xb5, 0xff, 0xf7];
    for (const c of left) expect(m.some(([lo, hi]) => c >= lo && c <= hi), c.toString(16)).toBe(false);
  });

  it("fonts v2 holds fonts v1's three faces with the same metrics, and each new face's files match the sha256 recorded with it", () => {
    const { fontSets } = disk();
    const f1 = fontSets[1]!, f2 = fontSets[2]!;
    expect(f2.fontsVersion).toBe(2);
    for (const k of ["display", "text", "textBold"] as const) {
      const { style, ...rest } = f2.fonts[k];
      expect(style, k).toMatch(/^(normal|italic)$/);
      expect(rest, k).toEqual(f1.fonts[k]);
    }
    const keys = Object.keys(f2.fonts).sort();
    expect(keys).toEqual(["bodoniItalic", "bodoniMedium", "bodoniMediumItalic", "cgMedium", "cgMediumItalic", "cgSemiBold", "cgSemiBoldItalic", "display", "jost", "jostMedium", "jostSemiBold", "manrope", "manropeBold", "manropeMedium", "manropeSemiBold", "pinyon", "text", "textBold"]);
    const read = (rel: string) => execFileSync("cat", [join(ROOT, rel)], { maxBuffer: 1 << 24 });
    for (const k of keys) {
      const face = (f2.fonts as Record<string, NonNullable<Fonts["fonts"]["display"]>>)[k]!;
      const woff2 = read(face.woff2);
      expect(createHash("sha256").update(woff2).digest("hex"), `${k} woff2`).toBe(face.woff2Sha256);
      expect(woff2.subarray(0, 4).toString("latin1"), k).toBe("wOF2");
      if (face.ttf) expect(createHash("sha256").update(read(face.ttf)).digest("hex"), `${k} ttf`).toBe(face.ttfSha256);
      expect(read(face.licence).toString("utf8"), k).toMatch(/SIL Open Font License/);
      expect(face.advances["32"], `${k} space`).toBeGreaterThan(0);
    }
  });

  it("E-J are cardTokens 3; the loader reads each with fonts v2 and every font an entry names is in fonts v2", () => {
    const c = loadCatalogue();
    expect(v3().map((d) => `${d.id}@${d.version}`)).toEqual([...V2.map((id) => `${id}@1`), ...V2.map((id) => `${id}@2`), ...V3.map((id) => `${id}@3`)]); // @2: v0.4.0 (tests/19); @3: v0.5.0 (tests/20)
    for (const e of v3()) {
      expect(fontsOf(e).fontsVersion, e.id).toBe(2);
      for (const [, l] of all(e)) if ("font" in l) expect(c.fontSets[2]!.fonts, `${e.id} ${l.id}`).toHaveProperty(l.font as string);
      for (const [, l] of all(e)) if (l.type === "qr" && l.caption) expect(c.fontSets[2]!.fonts).toHaveProperty(l.caption.font);
    }
    expect(c.fonts.fontsVersion).toBe(2); // the latest; A-D still draw with fonts v1 (fontSets[1])
  });
});

describe("A-D are the v0.2.0 release, byte for byte (KA 1494 ruling 1)", () => {
  let old: { loadCatalogue: typeof loadCatalogue; layoutPoints: typeof layoutPoints; printedWords: typeof printedWords } | null = null;
  let dir = "";
  beforeAll(async () => {
    // v0.2.0's own built package, from the tag, so the comparison is with what shipped (not with this branch's code).
    dir = mkdtempSync(join(tmpdir(), "pd-v020-"));
    const tar = execFileSync("git", ["archive", "--format=tar", "v0.2.0", "dist", "package.json"], { cwd: ROOT, maxBuffer: 1 << 26 });
    execFileSync("tar", ["-x", "-C", dir], { input: tar });
    old = (await import(pathToFileURL(join(dir, "dist/index.js")).href)) as typeof old;
  }, 120_000); // git archive + a cold import: seconds alone, longer beside a loaded box (a5-1521 m3 run: the 10 s default timed out)
  afterAll(() => { if (dir.startsWith(tmpdir()) && dir.includes("pd-v020-")) rmSync(dir, { recursive: true, force: true }); });

  it("the entries A@1-D@2 equal v0.2.0's, and their lock lines are v0.2.0's", () => {
    const now = disk().designs.filter((d) => d.cardTokens < 3);
    const then = old!.loadCatalogue().designs;
    expect(now.map((d) => sha256Hex(canonicalJson(d)))).toEqual(then.map((d) => sha256Hex(canonicalJson(d))));
    const lockThen = JSON.parse(execFileSync("git", ["show", "v0.2.0:published.lock.json"], { cwd: ROOT, encoding: "utf8" })) as { entries: Record<string, string>; files: Record<string, string> };
    const lock = disk().lock;
    for (const [k, v] of Object.entries(lockThen.entries)) expect(lock.entries[k], k).toBe(v);
    for (const [k, v] of Object.entries(lockThen.files)) expect(lock.files[k], k).toBe(v);
  });

  it("every A-D layout (each colour set, with and without the Equal Housing mark) is v0.2.0's, byte for byte", () => {
    let n = 0;
    for (const e of disk().designs.filter((d) => d.cardTokens < 3))
      for (const cs of e.colourSets)
        for (const eho of [true, false]) {
          expect(JSON.stringify(layoutPoints(e, cs.id, { equalHousingLogo: eho })), `${e.id}@${e.version} ${cs.id} ${eho}`).toBe(JSON.stringify(old!.layoutPoints(e, cs.id, { equalHousingLogo: eho })));
          n++;
        }
    expect(n).toBe(2 * (3 * 1 + 3) * 2); // A-C one colour set, D three; at v1 and v2; with and without the mark
  });

  it("every A-D words vector prints as v0.2.0 printed it, and the A-D vectors are v0.2.0's", () => {
    const show = (rel: string) => JSON.parse(execFileSync("git", ["show", `v0.2.0:${rel}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })) as { cases: Array<Record<string, unknown>> };
    for (const f of ["vectors/fit.json", "vectors/fill.json", "vectors/final.json"]) {
      const now = readJson<{ cases: Array<Record<string, unknown>> }>(f).cases.filter((c) => !String(c.name).startsWith("v3 "));
      expect(now, f).toEqual(show(f).cases);
    }
    expect(readJson<unknown>("vectors/sanitize.json")).toEqual(show("vectors/sanitize.json"));
    const fin = readJson<{ cases: Array<{ entry: string; version: number; kind: "farm" | "sphere"; field: string; text: string; values: Record<string, string> }> }>("vectors/final.json").cases;
    let n = 0;
    for (const c of fin.filter((x) => x.entry < "E")) {
      const e = disk().designs.find((d) => d.id === c.entry && d.version === c.version)!;
      expect(printedWords(e, c.kind, c.field, c.text, c.values), `${c.entry}@${c.version} ${c.field}`).toEqual(old!.printedWords(e, c.kind, c.field as "note", c.text, c.values));
      n++;
    }
    expect(n).toBe(365);
  });
});

describe("E-J on the card: clear of the zones, inside the safe inset, nothing under 6 pt (read directly)", () => {
  it("each message-side layer (its tile, its stroke with its arrowhead, its picture with its ring) is clear of Stannp's box and the USPS strip", () => {
    let n = 0;
    for (const e of v3()) {
      const zones = tokensOf(e).noArtZones.back.map((z) => z.rect);
      expect(zones.length, e.id).toBe(2);
      for (const l of e.back.layers) {
        // the back's colour fills are L-shaped around the zones: every fill too
        for (const z of zones) expect(hit(rectOf(l), z), `${e.id} back ${l.id}`).toBe(false);
        n++;
      }
    }
    expect(n).toBeGreaterThan(6 * 20);
  });

  it("each layer is inside the safe inset (a bleed layer inside the trim); the front's art may run to the bleed", () => {
    for (const e of v3()) {
      const g = tokensOf(e).geometry, s = g.safeInset;
      const safe = { x: s, y: s, w: g.trimW - 2 * s, h: g.trimH - 2 * s }, trim = { x: 0, y: 0, w: g.trimW, h: g.trimH };
      for (const [side, l] of all(e)) {
        const bleed = ("bleed" in l && l.bleed === true) || l.type === "fill" || l.type === "photo" || l.type === "fade";
        expect(inside(rectOf(l), bleed ? trim : safe), `${e.id} ${side} ${l.id}`).toBe(true);
      }
    }
  });

  it("no printed size is under 6 pt: words, sender lines, data, labels and QR captions", () => {
    let n = 0;
    for (const e of v3())
      for (const [side, l] of all(e)) {
        if ("minPt" in l) { expect(l.minPt as number, `${e.id} ${side} ${l.id}`).toBeGreaterThanOrEqual(6); n++; }
        if (l.type === "label") { expect(l.pt, `${e.id} ${side} ${l.id}`).toBeGreaterThanOrEqual(6); n++; }
        if (l.type === "qr" && l.caption) { expect(l.caption.pt, `${e.id} qr caption`).toBeGreaterThanOrEqual(6); n++; }
      }
    expect(n).toBeGreaterThan(6 * 15);
  });

  it("the worst-case legal words of LEGAL_MAX_CHARS fit every new entry's legal slot at 6 pt or more, on the message side", () => {
    for (const e of v3()) {
      const legal = e.back.layers.find((l) => l.type === "text" && l.slot === "legal")!;
      const f = fitText(legal, worst(LEGAL_MAX_CHARS));
      expect(f.fits && f.pt! >= 6, e.id).toBe(true);
      expect(e.front.layers.some((l) => l.type === "text" && l.slot === "legal"), e.id).toBe(false);
    }
  });

  it("each QR code is at least 0.9 in on a white square tile with a quiet zone of 4 modules, and every colour set's ink reads on its bg", () => {
    for (const e of v3()) {
      const qrs = all(e).filter(([, l]) => l.type === "qr");
      expect(qrs.length, e.id).toBeGreaterThanOrEqual(1);
      for (const [, q] of qrs) {
        if (q.type !== "qr") continue;
        expect([q.rect.w, q.rect.w >= 64.8, q.tile.colour], e.id).toEqual([q.rect.h, true, "#FFFFFF"]);
        const qz = (4 * q.rect.w) / 21;
        expect(q.rect.x - q.tile.rect.x >= qz && q.rect.y - q.tile.rect.y >= qz && q.tile.rect.x + q.tile.rect.w - q.rect.x - q.rect.w >= qz && q.tile.rect.y + q.tile.rect.h - q.rect.y - q.rect.h >= qz, e.id).toBe(true);
      }
      for (const c of e.colourSets) expect(contrastRatio(c.ink, c.bg), `${e.id} ${c.id}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("every one validates with its own tokens and fonts, and each names its card type", () => {
    for (const e of v3()) expect(validateEntry(e, tokensOf(e), fontsOf(e)), e.id).toEqual([]);
    const types = [["E", "homeValues"], ["F", "homeValues"], ["G", "homeValues"], ["H", "homeValues"], ["I", "justListed"], ["J", "neighbourIntro"]];
    expect(v3().map((e) => [e.id, e.cardType])).toEqual([...types, ...types, ...types.filter(([id]) => V3.includes(id!))]); // E@1-J@1, E@2-J@2, then E@3-H@3 and J@3
    for (const e of v3()) expect(CARD_TYPES).toContain(e.cardType);
  });
});

describe("E-J's words: our own defaults, every one editable, each prints (read directly)", () => {
  const FACT = /valu|worth|estimat|tax|market/i;

  it("every words field has a farm and a sphere default, each passes checkWords and prints as sent with the longest fills and with none", () => {
    let n = 0;
    for (const e of v3())
      for (const field of wordFields(e))
        for (const kind of ["farm", "sphere"] as const) {
          const t = e.defaults[kind][field]!;
          expect(t, `${e.id} ${kind} ${field}`).toBeTruthy();
          expect(checkWords(e, field, t).ok, `${e.id} ${kind} ${field}`).toBe(true);
          for (const values of [LONG, {}]) {
            const p = printedWords(e, kind, field, t, values);
            expect([p.words, p.dropped], `${e.id} ${kind} ${field} ${JSON.stringify(values)}`).toEqual(["as_sent", []]);
          }
          expect(t, `${e.id} ${kind} ${field}`).not.toMatch(FACT);
          n++;
        }
    expect(n).toBe(2 * (2 * (13 + 14 + 19 + 15 + 10 + 13) + (13 + 14 + 19 + 15 + 13))); // E-J's words fields, farm and sphere, at v1 and v2; E-H and J at v3
  });

  it("no default names an agent, a brokerage, a phone, a price or a figure: those print from the request (sender and data slots)", () => {
    for (const e of v3())
      for (const field of wordFields(e))
        for (const kind of ["farm", "sphere"] as const) {
          const t = e.defaults[kind][field]!;
          expect(t, `${e.id} ${kind} ${field}`).not.toMatch(/\$|\d{3}|@|realty|brokerage/i);
        }
    // the fixed labels (not editable: "Est. value", "Last sale"; the list numerals "01"-"06") hold no price or figure
    for (const e of v3()) for (const [, l] of all(e)) if (l.type === "label") expect(l.text, `${e.id} ${l.id}`).not.toMatch(/\d{3}|\$|\d,\d/);
  });

  it("no {zip} in any default, and no words slot on the message side that reaches below y 234 holds {zip}", () => {
    for (const e of v3()) {
      for (const f of wordFields(e)) for (const kind of ["farm", "sphere"] as const) expect(e.defaults[kind][f], `${e.id} ${f}`).not.toContain("{zip}");
      const low = e.back.layers.filter((l) => l.type === "text" && l.slot !== "legal" && l.slot !== "credit" && l.rect.y + l.rect.h > 234);
      for (const l of low) if (l.type === "text") expect(checkWords(e, l.slot === "words" ? l.field! : l.slot, "See the {zip} homes.").problems.map((p) => p.code), `${e.id} ${l.id}`).toContain("zip_low");
    }
  });
});

describe("E-J's data slots: printed when the request has them, left out when it does not (KA 1494 rulings 2, 3)", () => {
  const ids = (ls: Layer[]) => ls.map((l) => l.id);
  const ALWAYS = (e: DesignEntry) => ({
    front: e.front.layers.filter((l) => !slotOfLayer(l) && !onlyWithOf(l)).map((l) => l.id),
    back: e.back.layers.filter((l) => !slotOfLayer(l) && !onlyWithOf(l)).map((l) => l.id),
  });

  it("with no data, every data, picture and chart layer and every layer that goes with one is left out; the rest prints, in order, unmoved", () => {
    for (const e of v3()) {
      const none = layoutPoints(e, undefined, { data: {} });
      expect({ front: ids(none.front), back: ids(none.back) }, e.id).toEqual(ALWAYS(e));
      // the card still has its headline, note, legal words, QR code and sender name
      for (const must of ["headline", "note", "legal"]) expect([...none.front, ...none.back].some((l) => l.type === "text" && l.slot === must), `${e.id} ${must}`).toBe(true);
      expect([...none.front, ...none.back].some((l) => l.type === "qr"), e.id).toBe(true);
      expect(none.back.some((l) => l.type === "sender"), e.id).toBe(true);
      // nothing that stays moves
      const full = layoutPoints(e);
      for (const l of [...none.front, ...none.back]) expect(l.drawRect, `${e.id} ${l.id}`).toEqual([...full.front, ...full.back].find((x) => x.id === l.id)!.drawRect);
    }
  });

  it("with every slot, every layer prints (the designer's preview without the option prints the same)", () => {
    const every = Object.fromEntries(SLOTS.map((s) => [s, true]));
    for (const e of v3()) {
      const a = layoutPoints(e, undefined, { data: every }), b = layoutPoints(e);
      expect([ids(a.front), ids(a.back)], e.id).toEqual([ids(e.front.layers), ids(e.back.layers)]);
      expect(JSON.stringify(a), e.id).toBe(JSON.stringify(b));
    }
  });

  it("each slot alone brings exactly its own layers and the layers that go with it", () => {
    let n = 0;
    for (const e of v3())
      for (const s of SLOTS) {
        const got = layoutPoints(e, undefined, { data: { [s]: true } });
        const want = (ls: Layer[]) => ls.filter((l) => (!slotOfLayer(l) && !onlyWithOf(l)) || slotOfLayer(l) === s || onlyWithOf(l) === s).map((l) => l.id);
        expect([ids(got.front), ids(got.back)], `${e.id} ${s}`).toEqual([want(e.front.layers), want(e.back.layers)]);
        n++;
      }
    expect(n).toBe(17 * SLOTS.length); // E@1-J@1, E@2-J@2, E@3-H@3 and J@3
  });

  it("Keystone's page preview: value, last sale and tax bill and the sales-by-month chart are data slots, never fixed figures or bars", () => {
    const h = one("H");
    const front = h.front.layers;
    expect(front.filter((l) => l.type === "data").map((l) => [l.id, slotOfLayer(l)])).toEqual([
      ["homeStreet", "homeStreet"], ["homePlace", "homePlace"], ["homeValue", "homeValue"], ["lastSale", "lastSale"], ["taxBill", "taxBill"],
    ]);
    const chart = front.filter((l) => l.type === "chart");
    expect(chart.map((l) => [l.id, slotOfLayer(l)])).toEqual([["salesChart", "salesByMonth"]]);
    // the blur is a treatment of the real value, never a stand-in for it
    expect(front.find((l) => l.id === "homeValue")).toMatchObject({ type: "data", blur: true });
    // each figure's label goes with its figure: no "Last sale" over an empty line
    for (const l of front.filter((x) => x.type === "label" && onlyWithOf(x))) expect(["homeValue", "lastSale", "taxBill", "salesByMonth", "homeStreet"]).toContain(onlyWithOf(l));
    const noValue = layoutPoints(h, undefined, { data: { lastSale: true, taxBill: true, salesByMonth: true, homeStreet: true, homePlace: true } });
    expect(noValue.front.some((l) => slotOfLayer(l) === "homeValue" || onlyWithOf(l) === "homeValue")).toBe(false);
    expect(noValue.front.some((l) => slotOfLayer(l) === "lastSale")).toBe(true);
  });

  it("Ridgeline's kicker is the home's street (as in the approved mockup), and its rule goes with it", () => {
    const e = one("E");
    expect(e.front.layers.filter((l) => l.id === "kicker" || l.id === "kickerRule").map((l) => [l.id, l.type, slotOfLayer(l) ?? onlyWithOf(l)])).toEqual([
      ["kickerRule", "stroke", "homeStreet"], ["kicker", "data", "homeStreet"],
    ]);
    const none = layoutPoints(e, undefined, { data: {} }).front.map((l) => l.id);
    expect(none.includes("kicker") || none.includes("kickerRule")).toBe(false);
    expect(none).toContain("headline");
  });

  it("Open Door's listing figures and photos and every card's headshot and logo are optional slots", () => {
    const i = one("I");
    expect(i.front.layers.filter((l) => slotOfLayer(l)).map((l) => slotOfLayer(l))).toEqual(["listingPhoto1", "listingPhoto2", "agentLogo", "listingStreet", "listingPlace", "listingFacts", "listingPrice"]);
    const price = i.front.layers.find((l) => l.id === "priceLead")!;
    expect(onlyWithOf(price)).toBe("listingPrice"); // "Offered at" never prints over no price
    for (const e of v3()) for (const [, l] of all(e)) if (l.type === "image") expect(SLOTS).toContain(l.data);
    // the photographer credit is on every card whose front has a photo, and only there
    for (const e of v3()) expect(e.back.layers.some((l) => l.id === "credit"), e.id).toBe(e.front.layers.some((l) => l.type === "photo"));
  });

  it("refuses an unknown slot or a value that is not true or false (the caller's bug, said, never a guess)", () => {
    const e = one("H");
    expect(() => layoutPoints(e, undefined, { data: { homeWorth: true } as never })).toThrow(/not a data slot/);
    expect(() => layoutPoints(e, undefined, { data: { homeValue: "yes" } as never })).toThrow(/true or false/);
    expect(() => layoutPoints(e, undefined, { data: [] as never })).toThrow(/must be an object/);
  });
});

describe("entry schema 2: what the validator refuses", () => {
  const base = () => JSON.parse(JSON.stringify(one("H"))) as DesignEntry & Record<string, unknown>;
  const run = (e: unknown) => validateEntry(e, disk().tokenSets[3]!, disk().fontSets[2]!);
  const layer = (e: DesignEntry, id: string) => [...e.front.layers, ...e.back.layers].find((l) => l.id === id)! as Layer & Record<string, unknown>;

  it("an unknown key, an onlyWith on a photo, a font not in fonts v2, an unknown data slot", () => {
    let e = base(); layer(e, "headline").shadow = 2; expect(codes(run(e))).toContain("schema");
    e = base(); (e.front.layers.find((l) => l.type === "photo")! as unknown as Record<string, unknown>).onlyWith = "homeValue"; expect(codes(run(e))).toContain("schema");
    e = base(); layer(e, "headline").font = "comicSans"; expect(codes(run(e))).toContain("schema");
    e = base(); layer(e, "homeValue").data = "homeWorth"; expect(codes(run(e))).toContain("schema");
  });

  it("a words field named as a fixed slot, a field with no default, or two layers with one field", () => {
    let e = base(); layer(e, "kicker").field = "note"; expect(codes(run(e))).toContain("schema");
    e = base(); delete e.defaults.farm.kicker; expect(codes(run(e))).toContain("schema");
    e = base(); layer(e, "point2").field = "point1"; expect(codes(run(e))).toContain("schema");
  });

  it("the message side with no sender name, no legal slot, or a headline", () => {
    let e = base(); e.back.layers = e.back.layers.filter((l) => !(l.type === "sender" && l.content === "name")); expect(codes(run(e))).toContain("schema");
    e = base(); e.back.layers = e.back.layers.filter((l) => !(l.type === "text" && l.slot === "legal")); expect(codes(run(e))).toContain("schema");
    e = base(); e.back.layers.push({ ...(e.front.layers.find((l) => l.type === "text" && l.slot === "headline")!), id: "backHead" } as Layer); expect(codes(run(e))).toContain("schema");
  });

  it("a stroke, a framed picture or a chart on a zone; a place line low on the back; a lender word in a label; a label that does not fit", () => {
    let e = base();
    e.back.layers.push({ type: "stroke", id: "s", start: [300, 200], segments: [[380, 260]], colour: "#000000", width: 1 } as Layer);
    expect(codes(run(e))).toContain("in_no_art_zone");
    e = base();
    const portrait = layer(e, "portrait") as unknown as { rect: Rect };
    // its rect stops at y 229 (above the box at 229.68), its ring (gap 5, width 1) reaches 6 pt further: refused for the ring
    portrait.rect = { x: 560, y: 169, w: 60, h: 60 };
    expect(hit(portrait.rect, disk().tokenSets[3]!.noArtZones.back[0]!.rect)).toBe(false);
    expect(codes(run(e))).toEqual(expect.arrayContaining(["in_no_art_zone"]));
    e = base();
    e.back.layers.push({ type: "data", id: "place", data: "homePlace", rect: { x: 30, y: 300, w: 200, h: 10 }, font: "text", colour: "#000000", maxPt: 7.5, minPt: 6.5, lineHeight: 1.3, maxLines: 1 } as Layer);
    expect(codes(run(e))).toContain("zip_low");
    e = base(); layer(e, "valueTagText").text = "Call your loan officer"; expect(codes(run(e))).toContain("label_words");
    e = base(); layer(e, "valueTagText").text = "Scan to see every single figure"; expect(codes(run(e))).toContain("label_fit");
  });

  it("a schema-2 layer kind on an entry drawn with tokens v2 is refused (A-D's schema is unchanged)", () => {
    const a = JSON.parse(JSON.stringify(disk().designs.find((d) => d.id === "A" && d.version === 2)!)) as DesignEntry;
    a.front.layers.push({ type: "label", id: "l", text: "Hi", rect: { x: 40, y: 40, w: 80, h: 12 }, font: "text", pt: 8, colour: "#000000" } as Layer);
    expect(codes(validateEntry(a, disk().tokenSets[2]!, disk().fontSets[1]!))).toContain("schema");
  });
});

describe("case and tracking: the fit of schema 2's set type", () => {
  it("a tracked capital line measures each code point as advance x 1000 + tracking x unitsPerEm, the space too", () => {
    const e = one("I");
    const l = e.front.layers.find((x) => x.type === "data" && x.data === "listingPlace")!;
    if (l.type !== "data") throw new Error("not data");
    const face = disk().fontSets[2]!.fonts[l.font]!;
    const word = "SAMPLETON,", tr = l.tracking!;
    const units = [...word].reduce((u, ch) => u + face.advances[String(ch.codePointAt(0))]! * 1000 + tr * face.unitsPerEm, 0);
    // the largest pt at which this word fits the slot's width, by hand, equals fitText's answer for a slot that holds only it
    const narrow = { ...l, rect: { ...l.rect, w: (units * l.maxPt) / (face.unitsPerEm * 1000) } };
    expect(fitText(narrow, "Sampleton,").pt).toBe(l.maxPt);
    const tooNarrow = { ...l, minPt: l.maxPt, rect: { ...l.rect, w: narrow.rect.w - 0.01 } };
    expect(fitText(tooNarrow, "Sampleton,").fits).toBe(false);
    expect(fitText(l, "Straße é").lines).toEqual(["STRAßE É"]);
    // two words on one line: the space between them is one advance and ONE tracking, exactly (a5-1521 m12 lived without this)
    const u = (s: string) => [...s].reduce((t, ch) => t + face.advances[String(ch.codePointAt(0))]! * 1000 + tr * face.unitsPerEm, 0);
    const both = u("SAMPLE") + u(" ") + u("TON");
    const exact = { ...l, minPt: l.maxPt, rect: { ...l.rect, w: (both * l.maxPt) / (face.unitsPerEm * 1000) } };
    expect(fitText(exact, "Sample ton")).toMatchObject({ fits: true, pt: l.maxPt, lines: ["SAMPLE TON"] });
    expect(fitText({ ...exact, rect: { ...exact.rect, w: exact.rect.w - 0.01 } }, "Sample ton").fits).toBe(false);
  });
});
