// HA-3758 (AUDIT 120, KA 1300 ruling): one final-fallback rule for the words printed in a slot, shared with Report-Engine's
// port as vectors/final.json (expectations from an independent Python reference):
//   (1) fitText never throws: a glyph the font lacks means unfit, with a reason;
//   (2) a fill that can't print in the slot, or holds a word too wide for the slot at minPt, is dropped as if missing, and
//       the sentence is re-read by the fill rule;
//   (3) if the words are refused, or still don't fit, the slot prints the entry's default with every fill missing, which
//       the validator proves is not empty and fits;
//   (4) words that are empty after the fill (a field that is only a token) fall back the same way.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkWords, fillWords, fitText, loadCatalogue, printedWords, validateEntry } from "../src/index.js";
import type { DesignEntry, FillValues } from "../src/types.js";
import { codes, disk, entryFromDisk, layerOf, readJson, ROOT } from "./helpers.js";

interface FinalCase {
  name: string;
  entry: string;
  version: number;
  kind: "farm" | "sphere";
  field: "headline" | "note" | "legal";
  text: string;
  values: FillValues;
  expect: {
    text: string;
    pt: number | null;
    lines: string[];
    words: "as_sent" | "default_used";
    why: null | "refused" | "empty" | "does_not_fit" | "lender_words";
    dropped: Array<{ key: string; reason: string }>;
  };
}

const FILE = "vectors/final.json";
const cases: FinalCase[] = existsSync(join(ROOT, FILE)) ? readJson<{ cases: FinalCase[] }>(FILE).cases : [];
const byId = (id: string, version = 1): DesignEntry => {
  const e = loadCatalogue().designs.find((d) => d.id === id && d.version === version);
  if (!e) throw new Error(`${id}@${version}`);
  return e;
};

describe("(HA-3758) the final fallback", () => {
  it("vectors/final.json holds the ruling's probes (48 W's, 東京, {street} alone) for every entry", () => {
    expect(existsSync(join(ROOT, FILE)), FILE).toBe(true);
    for (const id of ["A", "B", "C", "D"]) {
      const mine = cases.filter((c) => c.entry === id);
      expect(mine.some((c) => c.values.street === "W".repeat(48)), `${id}: 48 W's`).toBe(true);
      expect(mine.some((c) => c.values.street === "東京"), `${id}: 東京`).toBe(true);
      expect(mine.some((c) => c.text === "{street}"), `${id}: {street} alone`).toBe(true);
    }
    // Every outcome of the rule is exercised.
    const seen = new Set(cases.map((c) => `${c.expect.words}/${c.expect.why}`));
    for (const k of ["as_sent/null", "default_used/refused", "default_used/empty", "default_used/does_not_fit"]) expect([...seen]).toContain(k);
    const reasons = new Set(cases.flatMap((c) => c.expect.dropped.map((d) => d.reason)));
    expect([...reasons].sort()).toEqual(["cannot_print", "too_wide"]);
  });

  it("printedWords is part of the API", () => {
    expect(typeof printedWords).toBe("function");
  });

  describe("vectors", () => {
    for (const c of cases)
      it(c.name, () => {
        expect(printedWords(byId(c.entry, c.version), c.kind, c.field, c.text, c.values)).toEqual(c.expect);
      });
  });

  it("every default_used answer is the entry's default with every fill missing, and it fits its slot (headline and note)", () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases.filter((x) => x.expect.words === "default_used" && x.field !== "legal")) {
      const e = byId(c.entry, c.version);
      const field = c.field as "headline" | "note";
      const want = fillWords(e.defaults[c.kind][field], {});
      expect(c.expect.text, c.name).toBe(want);
      const f = fitText(layerOf(e, field), want);
      expect(f.fits && want !== "", c.name).toBe(true);
      expect([c.expect.pt, c.expect.lines], c.name).toEqual([f.pt, f.lines]);
    }
  });

  it("the audit's probes on every entry's farm note: a 48-W street and 東京 are dropped, the rest prints as sent", () => {
    for (const e of loadCatalogue().designs) {
      const note = e.defaults.farm.note;
      for (const [street, reason] of [["W".repeat(48), "too_wide"], ["東京", "cannot_print"]] as const) {
        const r = printedWords(e, "farm", "note", note, { firstName: "Testfirst", street, zip: "84121" });
        expect(r.words, `${e.id} ${street}`).toBe("as_sent");
        // A note with no {street} (G's) has nothing to drop.
        expect(r.dropped, `${e.id} ${street}`).toEqual(note.includes("{street}") ? [{ key: "street", reason }] : []);
        expect(r.text, `${e.id} ${street}`).toBe(fillWords(note, { firstName: "Testfirst", zip: "84121" }));
      }
    }
  });

  it("rule (4): a headline that is only {street}, with no street, prints the default headline", () => {
    for (const e of loadCatalogue().designs) {
      const r = printedWords(e, "sphere", "headline", "{street}", {});
      expect([r.words, r.why, r.text], e.id).toEqual(["default_used", "empty", fillWords(e.defaults.sphere.headline, {})]);
    }
  });

  it("HA-3772 (1): words that turn into lender words when a fill drops out are refused as typed (every subset of their fills)", () => {
    const A = byId("A");
    // "NM{first name}LS" with no first name prints "NMLS" (AUDIT 120 P2's probe).
    for (const [field, text, phrase] of [
      ["note", "Call NM{first name}LS today.", "nmls"],
      ["note", "Ask your loan {street} officer.", "loan officer"],
      ["headline", "Local {zip} lender", "local lender"],
      ["note", "A commitment {first name} to {zip} lend.", "commitment to lend"],
      ["note", "A commitment {first name} to lend.", "commitment to lend"],
    ] as const) {
      const r = checkWords(A, field, text);
      expect(r.problems.map((p) => [p.code, p.detail]), text).toEqual([["lender_words", phrase]]);
    }
    // Only the drop rule's own outputs are read: a token kept in place never joins letters.
    expect(checkWords(A, "note", "Hi {first name}, the {zip} market at {street}.").ok).toBe(true);
    expect(checkWords(A, "note", "NM {first name} and LS").ok).toBe(true);
  });

  it("HA-3772 (2): a lender phrase made by a value at render prints the default with every fill missing", () => {
    const A = byId("A");
    const p = printedWords(A, "farm", "note", "Call NM{first name} today.", { firstName: "LS" });
    expect([p.text, p.words, p.why]).toEqual([fillWords(A.defaults.farm.note, {}), "default_used", "lender_words"]);
    const q = printedWords(A, "sphere", "headline", "{first name}, see your page", { firstName: "Loan Officer" });
    expect([q.words, q.why]).toEqual(["default_used", "lender_words"]);
    const ok = printedWords(A, "farm", "note", "Call NM{first name} today.", { firstName: "Testfirst" });
    expect([ok.text, ok.words]).toEqual(["Call NMTestfirst today.", "as_sent"]);
  });

  it("HA-3772: final.json and sanitize.json carry both rules, from the Python reference", () => {
    expect(cases.filter((c) => c.expect.why === "lender_words").length).toBeGreaterThanOrEqual(4);
    const san = readJson<{ checkWords: Array<{ name: string; problems: Array<{ code: string }> }> }>("vectors/sanitize.json");
    expect(san.checkWords.filter((c) => c.name.startsWith("HA-3772") && c.problems.some((p) => p.code === "lender_words")).length).toBeGreaterThanOrEqual(3);
  });

  it("the validator refuses a default that is empty with every fill missing (the floor rule (3) stands on)", () => {
    const { tokens, fonts } = disk();
    const e = entryFromDisk("D");
    e.defaults.farm.headline = "{street}";
    const p = validateEntry(e, tokens, fonts);
    expect(codes(p)).toContain("default_words");
    expect(p.map((x) => x.message).join(" ")).toMatch(/empty/);
  });
});
