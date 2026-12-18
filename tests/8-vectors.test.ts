// Spec test (8): the fill vectors (drop-out cases) and the sanitise vectors (controls, bidi, zero-width, NFC, unknown
// token, out-of-font glyph, lender vocabulary) pass; and the fit vectors (expectations from an independent Python reference).
import { describe, expect, it } from "vitest";
import { checkWords, countChars, fillWords, fitText, loadCatalogue, sanitize } from "../src/index.js";
import type { FillValues } from "../src/types.js";
import { layerOf, readJson } from "./helpers.js";

interface FillCase { name: string; text: string; values: FillValues; out: string }
interface SanCase { name: string; in: string; out: string }
interface CheckCase { name: string; entry: string; field: "headline" | "note"; in: string; ok: boolean; out?: string; problems: Array<{ code: string; detail: string }> }
interface FitCase { name: string; entry: string; version: number; layer: string; text: string; expect: { fits: boolean; pt: number | null; lines: string[] } }

const fill = readJson<{ cases: FillCase[] }>("vectors/fill.json").cases;
const san = readJson<{ sanitize: SanCase[]; checkWords: CheckCase[] }>("vectors/sanitize.json");
const fit = readJson<{ cases: FitCase[] }>("vectors/fit.json").cases;
const byId = (id: string) => {
  const e = loadCatalogue().designs.find((d) => d.id === id && d.version === 1);
  if (!e) throw new Error(id);
  return e;
};

describe("(8) vectors", () => {
  it("has the cases the spec asks for", () => {
    const names = fill.map((c) => c.name).join("\n");
    for (const must of ["first name missing", "street missing", "zip missing", "all three missing", "fill at the start", "fill at the end", "fill twice", "full stop", "exclamation", "question", "semicolon", "colon", "comma"])
      expect(names).toContain(must);
    const s = [...san.sanitize, ...san.checkWords].map((c) => c.name).join("\n");
    for (const must of ["control", "bidi", "zero-width", "NFC", "unknown fill", "cannot draw", "lender"]) expect(s).toContain(must);
    expect(fit.length).toBe(40);
  });

  describe("fillWords", () => {
    for (const c of fill) it(c.name, () => expect(fillWords(c.text, c.values)).toBe(c.out));
  });

  describe("sanitize", () => {
    for (const c of san.sanitize) it(c.name, () => expect(sanitize(c.in)).toBe(c.out));
  });

  describe("checkWords", () => {
    for (const c of san.checkWords)
      it(c.name, () => {
        const r = checkWords(byId(c.entry), c.field, c.in);
        expect(r.problems.map((p) => ({ code: p.code, detail: p.detail }))).toEqual(c.problems);
        expect(r.ok).toBe(c.ok);
        if (c.ok) expect(r.text).toBe(c.out);
        for (const p of r.problems) expect(p.message.length).toBeGreaterThan(10);
      });
  });

  describe("fitText", () => {
    for (const c of fit)
      it(c.name, () => {
        const e = byId(c.entry);
        expect(fitText(layerOf(e, c.layer), c.text)).toEqual(c.expect);
      });
  });

  it("every entry's default words have a vector for all fills present, each missing alone, and all missing (KA 1300 12:56Z)", () => {
    const combos = [["firstName", "street", "zip"], ["street", "zip"], ["firstName", "zip"], ["firstName", "street"], []].map((k) => k.join(","));
    let n = 0;
    for (const e of loadCatalogue().designs)
      for (const kind of ["farm", "sphere"] as const)
        for (const field of ["headline", "note"] as const) {
          const text = e.defaults[kind][field];
          const have = fill.filter((c) => c.text === text).map((c) => Object.keys(c.values).sort().join(","));
          for (const want of combos) expect(have, `${e.id} ${kind} ${field}: values {${want}}`).toContain(want);
          for (const c of fill.filter((x) => x.text === text)) {
            // A correct sentence: no token left, no empty slot ("at has"), no stray spacing or leading punctuation.
            expect(c.out, c.name).not.toMatch(/[{}]| {2}| [,.!?;:]|^[,;:]| at has /);
            expect(c.out, c.name).toMatch(/^[A-Z].*[.?!]$/);
            n++;
          }
        }
    expect(n).toBeGreaterThanOrEqual(4 * 4 * 5);
  });

  it("countChars counts code points after NFC", () => {
    expect(countChars("e\u0301")).toBe(1);
    expect(countChars("\u{1F3E0}")).toBe(1);
    expect(countChars("{first name}")).toBe(12);
  });
});
