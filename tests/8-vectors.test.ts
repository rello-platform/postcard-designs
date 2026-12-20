// Spec test (8): the fill vectors (drop-out cases) and the sanitise vectors (controls, bidi, zero-width, NFC, unknown
// token, out-of-font glyph, lender vocabulary) pass; and the fit vectors (expectations from an independent Python reference).
import { describe, expect, it } from "vitest";
import { checkWords, countChars, fillWords, fitText, lenderFold, loadCatalogue, sanitize, wordFields } from "../src/index.js";
import type { FillValues } from "../src/types.js";
import { layerOf, readJson } from "./helpers.js";

interface FillCase { name: string; text: string; values: FillValues; out: string; field?: "legal" }
interface SanCase { name: string; in: string; out: string }
interface CheckCase { name: string; entry: string; version?: number; field: "headline" | "note" | "legal"; in: string; ok: boolean; out?: string; problems: Array<{ code: string; detail: string }> }
interface FitCase { name: string; entry: string; version: number; layer: string; text: string; expect: { fits: boolean; pt: number | null; lines: string[]; reason: string | null } }
interface FoldCase { name: string; in: string; out: string }

const fill = readJson<{ cases: FillCase[] }>("vectors/fill.json").cases;
const san = readJson<{ sanitize: SanCase[]; checkWords: CheckCase[]; lenderFold?: FoldCase[] }>("vectors/sanitize.json");
const fit = readJson<{ cases: FitCase[] }>("vectors/fit.json").cases;
const byId = (id: string, version = 1) => {
  const e = loadCatalogue().designs.find((d) => d.id === id && d.version === version);
  if (!e) throw new Error(`${id}@${version}`);
  return e;
};

describe("(8) vectors", () => {
  it("has the cases the spec asks for", () => {
    const names = fill.map((c) => c.name).join("\n");
    for (const must of ["first name missing", "street missing", "zip missing", "all three missing", "fill at the start", "fill at the end", "fill twice", "full stop", "exclamation", "question", "semicolon", "colon", "comma"])
      expect(names).toContain(must);
    const s = [...san.sanitize, ...san.checkWords].map((c) => c.name).join("\n");
    for (const must of ["control", "bidi", "zero-width", "NFC", "unknown fill", "cannot draw", "lender"]) expect(s).toContain(must);
    // 66 for A-D at v1 (the legal slot: LEGAL_MAX_CHARS, +1, the default with the largest fills) and the same 66 at v2; then
    // catalogue v2's ("v3 ..." cases, U-10): E-J's every words field, data slot, legal and credit (a5-1521 ref gen3).
    expect(fit.filter((c) => !c.name.startsWith("v3 ")).length).toBe(132);
    expect(fit.filter((c) => c.name.startsWith("v3 ")).length).toBe(272);
    // HA-3758 (1): every fit vector states its reason; the out-of-font probe is there for every entry.
    for (const c of fit) expect(c.expect, c.name).toHaveProperty("reason");
    expect(fit.filter((c) => c.text.includes("東京") && c.expect.reason === "cannot_print").length).toBe(16 + 6); // A-D twice at v1 and v2 (headline, note); E-J the note
  });

  it("4b: the credit is one 6 pt line; a second only when the name doesn't fit on one (vectors on every photo entry)", () => {
    const credit = fit.filter((c) => c.layer === "credit");
    for (const id of ["A", "B", "C"]) {
      const mine = credit.filter((c) => c.entry === id && c.version === 1);
      expect(mine.map((c) => c.expect.lines.length).sort(), id).toEqual([1, 2]);
      expect(credit.filter((c) => c.entry === id && c.version === 2).map((c) => c.expect.lines.length).sort(), `${id}@2`).toEqual([1, 2]);
      for (const c of mine) {
        expect(c.text, c.name).toMatch(/^Front photo: .+ \/ Unsplash$/);
        expect([c.expect.fits, c.expect.pt], c.name).toEqual([true, 6]);
        // Never cut: every word of the credit is printed.
        expect(c.expect.lines.join(" "), c.name).toBe(c.text);
        // And the live slot gives the same answer (the slot keeps 2 lines at 6 pt).
        expect(fitText(layerOf(byId(id), "credit"), c.text), c.name).toEqual(c.expect);
      }
      const slot = layerOf(byId(id), "credit") as { maxLines: number; maxPt: number; minPt: number };
      expect([slot.maxLines, slot.maxPt, slot.minPt], id).toEqual([2, 6, 6]);
    }
  });

  it("5 (4c): a typed line break in the headline is refused; in the note it is a space", () => {
    for (const lb of ["\n", "\r\n", "\u2028", "\u0085"]) {
      const r = checkWords(byId("A"), "headline", `Your home${lb}has its own page.`);
      expect(r.problems.map((p) => p.code), JSON.stringify(lb)).toEqual(["line_break"]);
      expect(checkWords(byId("A"), "note", `Your home${lb}has its own page.`).ok, JSON.stringify(lb)).toBe(true);
    }
    expect(checkWords(byId("A"), "headline", "Your home\thas its own page.").ok).toBe(true); // a tab is a space, not a line
    expect(san.checkWords.filter((c) => c.field === "headline" && c.problems.some((p) => p.code === "line_break")).length).toBeGreaterThanOrEqual(2);
  });

  it("6 (4d): a { or } that is not part of a whole known fill is refused", () => {
    for (const s of ["Hi {foo{zip}}", "The {zip market", "The zip} market", "The {{zip}} market", "A lone { brace"]) {
      expect(checkWords(byId("A"), "note", s).problems.map((p) => p.code), s).toContain("stray_brace");
    }
    expect(checkWords(byId("A"), "note", "Hi {first name}, the {zip} market at {street}.").ok).toBe(true);
    const ins = san.checkWords.map((c) => c.in);
    for (const s of ["{foo{zip}}", "{zip", "zip}", "{{zip}}"]) expect(ins.some((x) => x.includes(s)), s).toBe(true);
  });

  it("HA-3758 (1): fitText never throws: a glyph the slot's font lacks is unfit, with a reason", () => {
    for (const e of loadCatalogue().designs)
      for (const id of ["headline", "note"]) {
        expect(() => fitText(layerOf(e, id), "東京"), `${e.id} ${id}`).not.toThrow();
        expect(fitText(layerOf(e, id), "Hi 東京"), `${e.id} ${id}`).toEqual({ fits: false, pt: null, lines: [], reason: "cannot_print" });
      }
  });

  describe("fillWords", () => {
    for (const c of fill) it(c.name, () => expect(fillWords(c.text, c.values, c.field ?? "note")).toBe(c.out));
  });

  describe("sanitize", () => {
    for (const c of san.sanitize) it(c.name, () => expect(sanitize(c.in)).toBe(c.out));
  });

  describe("checkWords", () => {
    for (const c of san.checkWords)
      it(c.name, () => {
        const r = checkWords(byId(c.entry, c.version ?? 1), c.field, c.in);
        expect(r.problems.map((p) => ({ code: p.code, detail: p.detail }))).toEqual(c.problems);
        expect(r.ok).toBe(c.ok);
        if (c.ok) expect(r.text).toBe(c.out);
        for (const p of r.problems) expect(p.message.length).toBeGreaterThan(10);
      });
  });

  describe("fitText", () => {
    for (const c of fit)
      it(c.name, () => {
        const e = byId(c.entry, c.version);
        expect(fitText(layerOf(e, c.layer), c.text)).toEqual(c.expect);
      });
  });

  it("every entry's default words have a vector for all fills present, each missing alone, and all missing (KA 1300 12:56Z)", () => {
    const combos = [["firstName", "street", "zip"], ["street", "zip"], ["firstName", "zip"], ["firstName", "street"], []].map((k) => k.join(","));
    let n = 0;
    for (const e of loadCatalogue().designs)
      for (const kind of ["farm", "sphere"] as const)
        for (const field of wordFields(e)) { // headline, note and (schema 2) every words field
          const text = e.defaults[kind][field]!;
          const have = fill.filter((c) => c.text === text).map((c) => Object.keys(c.values).sort().join(","));
          for (const want of combos) expect(have, `${e.id} ${kind} ${field}: values {${want}}`).toContain(want);
          for (const c of fill.filter((x) => x.text === text)) {
            // No token left, no empty slot ("at has"), no stray spacing or leading punctuation.
            expect(c.out, c.name).not.toMatch(/[{}]| {2}| [,.!?;:]|^[,;:]| at has /);
            // A-D's headline and note, and every note, are sentences. E-J's other words are the designs' short lines
            // (a kicker "Your home,", a script headline "at a glance", a point "Free to open"), each its own line on the card.
            if (field === "note" || e.cardTokens < 3) expect(c.out, c.name).toMatch(/^[A-Z].*[.?!]$/);
            n++;
          }
        }
    expect(n).toBeGreaterThanOrEqual(4 * 4 * 5 * 2 + 450); // A-D, and the 450 "v3 " fill cases of E-J
  });

  describe("H-2664: the lender case-fold is data (tokens.words.lenderFold), pinned by vectors", () => {
    it("has the vectors the ruling names: ı, İ, ſ, ß and fullwidth letters", () => {
      const ins = (san.lenderFold ?? []).map((c) => c.in).join("\n");
      for (const ch of ["\u0131", "\u0130", "\u017f", "\u00df", "\uff2c", "\uff4f"]) expect(ins, `U+${ch.codePointAt(0)!.toString(16)}`).toContain(ch);
      const cw = san.checkWords.map((c) => c.in).join("\n");
      for (const ch of ["\u0131", "\u0130", "\u017f", "\u00df", "\uff4c"]) expect(cw, `checkWords U+${ch.codePointAt(0)!.toString(16)}`).toContain(ch);
    });
    for (const c of san.lenderFold ?? []) it(c.name, () => expect(lenderFold(c.in)).toBe(c.out));

    it("the audit's probe: 'loan offıcer' and 'loan offİcer' are refused, as Report-Engine's IGNORECASE regex refuses them", () => {
      for (const s of ["Call your loan off\u0131cer today.", "Call your loan off\u0130cer today."]) {
        const r = checkWords(byId("A"), "note", s);
        expect(r.problems.map((p) => [p.code, p.detail]), s).toEqual([["lender_words", "loan officer"]]);
      }
    });
  });

  it("countChars counts code points after NFC", () => {
    expect(countChars("e\u0301")).toBe(1);
    expect(countChars("\u{1F3E0}")).toBe(1);
    expect(countChars("{first name}")).toBe(12);
  });
});
