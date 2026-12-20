import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalJson, checkWords, entry, entrySha256, isSelectable, prettyJson, fillWords, fitText, layoutPoints, loadCatalogue, sha256Hex, wordFields } from "../src/index.js";
import { layerOf, ROOT } from "./helpers.js";

describe("the catalogue", () => {
  it("holds A Summit, B Porch, C Canyon, D Bold at version 1 (retired: v1's dividers ran into the USPS barcode strip) and at version 2 (selectable)", () => {
    const c = loadCatalogue();
    expect(c.retired).toEqual(["A@1", "B@1", "C@1", "D@1", "E@1", "F@1", "G@1", "H@1", "I@1", "J@1", "E@2", "F@2", "G@2", "H@2", "I@2", "J@2"]);
    expect(c.designs.map((d) => [d.id, d.key, d.name, d.version, d.cardTokens, isSelectable(d)])).toEqual([
      ["A", "summit", "Summit", 1, 1, false],
      ["B", "porch", "Porch", 1, 1, false],
      ["C", "canyon", "Canyon", 1, 1, false],
      ["D", "bold", "Bold", 1, 1, false],
      ["A", "summit", "Summit", 2, 2, true],
      ["B", "porch", "Porch", 2, 2, true],
      ["C", "canyon", "Canyon", 2, 2, true],
      ["D", "bold", "Bold", 2, 2, true],
      // catalogue v2 (U-10, KA 1494): the six approved designs, drawn with tokens v3 (fonts v2)
      ["E", "ridgeline", "Ridgeline", 1, 3, false],
      ["F", "daylight", "Daylight", 1, 3, false],
      ["G", "almanac", "Almanac", 1, 3, false],
      ["H", "keystone", "Keystone", 1, 3, false],
      ["I", "open-door", "Open Door", 1, 3, false],
      ["J", "hello", "Hello", 1, 3, false],
      // v0.4.0 (AUDIT 162 P3, KA 1524): the legal block holds A@2's 11 lines at 6 pt; E@1-J@1 retired (tests/19)
      ["E", "ridgeline", "Ridgeline", 2, 3, false],
      ["F", "daylight", "Daylight", 2, 3, false],
      ["G", "almanac", "Almanac", 2, 3, false],
      ["H", "keystone", "Keystone", 2, 3, false],
      ["I", "open-door", "Open Door", 2, 3, false],
      ["J", "hello", "Hello", 2, 3, false],
      // v0.5.0 (AUDIT 164 HA-4235, KA 1547): the legal block holds the metrics' worst case, 12 lines at 6 pt; E@2-J@2 retired (tests/20)
      ["E", "ridgeline", "Ridgeline", 3, 3, true],
      ["F", "daylight", "Daylight", 3, 3, true],
      ["G", "almanac", "Almanac", 3, 3, true],
      ["H", "keystone", "Keystone", 3, 3, true],
      ["I", "open-door", "Open Door", 3, 3, true],
      ["J", "hello", "Hello", 3, 3, true],
    ]);
  });

  it("D-5: A-C require a photo, D has none (with no photo key only D can be chosen)", () => {
    expect(loadCatalogue().designs.map((d) => d.photoSlot.mode)).toEqual(["required", "required", "required", "none", "required", "required", "required", "none", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required", "required"]);
  });

  it("D-6: no neighbourhood fallback: every photo fallback is a colour", () => {
    for (const d of loadCatalogue().designs) if (d.photoSlot.mode !== "none") expect(d.photoSlot.fallbackColour).toMatch(/^(#[0-9A-F]{6}|@(bg|ink|accent))$/);
  });

  it("D's colour sets are the mockup's Sand, Sage and Sky", () => {
    expect(entry("D", 1)!.colourSets.map((c) => [c.id, c.bg, c.ink, c.accent])).toEqual([
      ["sand", "#F3E6CC", "#2A2116", "#B5651D"],
      ["sage", "#DCE6D9", "#14301F", "#2F7D5B"],
      ["sky", "#DCE7F3", "#14263F", "#3B5998"],
    ]);
  });

  it("every entry's default words pass checkWords, and fit with the longest fills", () => {
    const longest = { firstName: "Testfirstabcdefghijklmno", street: "14820 W Sample Ridge Mountain View Dr Unit 12000", zip: "84121" };
    for (const d of loadCatalogue().designs)
      for (const kind of ["farm", "sphere"] as const)
        for (const field of ["headline", "note"] as const) {
          const words = d.defaults[kind][field];
          const r = checkWords(d, field, words);
          expect(r.problems, `${d.id} ${kind} ${field}`).toEqual([]);
          for (const values of [longest, {}]) expect(fitText(layerOf(d, field), fillWords(words, values)).fits, `${d.id} ${kind} ${field}`).toBe(true);
        }
  });

  it("HA-3756: no default promises a fact a home may lack (a home with no value and no tax bill on record)", () => {
    // The audit's DC home: no value and no tax bill. fillWords can only drop or insert a name, a street and a ZIP, never a
    // fact, so the default words must not mention one, whatever fills the home has.
    const home = { firstName: "Testfirst", street: "1482 E Sample Ridge Dr", zip: "84121", value: null, taxBill: null };
    const subsets: Array<Array<"firstName" | "street" | "zip">> = [[], ["firstName"], ["street"], ["zip"], ["firstName", "street"], ["firstName", "zip"], ["street", "zip"], ["firstName", "street", "zip"]];
    const FACT = /valu|worth|estimat|tax|market/i; // "market": a section some pages lack (KA 14:45Z)
    // The instrument: it finds the old promises, and passes a true invitation.
    expect("Scan the front to see a current estimate for your home.").toMatch(FACT);
    expect("its value, your tax bill and the {zip} market").toMatch(FACT);
    expect("What is your home worth today?").toMatch(FACT);
    expect("…has its own free page with what's on record for it and the {zip} market. Scan the front to see it.").toMatch(FACT);
    expect("…has its own free page with what's on record for it. Scan the front to see it.").not.toMatch(FACT);
    let n = 0;
    for (const d of loadCatalogue().designs)
      for (const kind of ["farm", "sphere"] as const)
        for (const field of wordFields(d)) { // headline, note and (schema 2) every words field
          const words = d.defaults[kind][field]!;
          expect(words, `${d.id}@${d.version} ${kind} ${field}`).not.toMatch(FACT);
          for (const keys of subsets) {
            const values = Object.fromEntries(keys.map((k) => [k, home[k]]));
            expect(fillWords(words, values), `${d.id}@${d.version} ${kind} ${field} {${keys}}`).not.toMatch(FACT);
            n++;
          }
        }
    const fields = loadCatalogue().designs.reduce((a, d) => a + wordFields(d).length, 0);
    expect(fields).toBe(8 * 2 + 2 * (13 + 14 + 19 + 15 + 10 + 13) + (13 + 14 + 19 + 15 + 10 + 13)); // A-D: 2 each; E-J: their words fields, at v1, v2 and v3
    expect(n).toBe(fields * 2 * 8);
  });

  it("4a: retirement lives outside the hashed entry: no entry has a selectable key; the picker reads catalogue/retired.v1.json", () => {
    for (const d of loadCatalogue().designs) expect(Object.keys(d), `${d.id}@${d.version}`).not.toContain("selectable");
    const a = entry("A", 1)!;
    expect(isSelectable(a)).toBe(false); // A@1 is on the list since tokens v2 (tests/14-usps-zones.test.ts)
    const sha = entrySha256(a);
    // Retiring A@1 changes nothing in A@1: its sha (the approval pin) is the same with or without it in the list.
    expect(isSelectable(a, ["A@1"])).toBe(false);
    expect(isSelectable(a, ["B@1"])).toBe(true);
    expect(isSelectable(a, [])).toBe(true);
    expect(entrySha256(a)).toBe(sha);
  });

  it("entry() finds a published entry and answers null for an unknown one", () => {
    expect(entry("A", 1)!.key).toBe("summit");
    expect(entry("A", 2)!.cardTokens).toBe(2);
    expect(entry("A", 3)).toBeNull();
    expect(entry("Z", 1)).toBeNull();
  });

  it("loadCatalogue() checks every entry against the lock, and hands out copies a caller cannot use to change it", () => {
    const a = loadCatalogue().designs[0]!;
    const sha = entrySha256(a);
    a.description = "changed by a caller";
    expect(entrySha256(loadCatalogue().designs[0]!)).toBe(sha);
    expect(loadCatalogue().lock.entries["A@1"]).toBe(sha);
  });

  it("layoutPoints resolves colour references, extends bleed edges, and reports the frame", () => {
    const l = layoutPoints(entry("D", 1)!, "sky");
    expect(l.trim).toEqual({ w: 648, h: 432 });
    expect(l.colourSet.id).toBe("sky");
    const bg = l.front.find((x) => x.id === "background")!;
    expect(bg.drawRect).toEqual({ x: -8.64, y: -8.64, w: 648 + 2 * 8.64, h: 432 + 2 * 8.64 });
    expect(bg.colour).toBe("#DCE7F3");
    const bar = l.front.find((x) => x.id === "colourBar")!;
    expect(bar.drawRect).toEqual({ x: 27, y: 27, w: 69, h: 9 });
    const back = layoutPoints(entry("A", 1)!).back.find((x) => x.id === "accentBar")!;
    expect(back.drawRect).toEqual({ x: 24, y: -8.64, w: 60, h: 6 + 8.64 });
    expect(back.colour).toBe("#0F3325");
    expect(() => layoutPoints(entry("D", 1)!, "plum")).toThrow(/plum/);
    expect(layoutPoints(entry("D", 1)!).colourSet.id).toBe("sand");
  });

  it("sha256Hex equals node:crypto on varied input", () => {
    const inputs = ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "é✨\u{1F3E0}", "\u07FF\u0800\uFFFF\u{10000}\u{10FFFF}", "lone \uD800 surrogate", "x".repeat(1000), readFileSync(join(ROOT, "catalogue/designs.json"), "utf8")];
    for (const s of inputs) expect(sha256Hex(s)).toBe(createHash("sha256").update(s, "utf8").digest("hex"));
  });

  it("each shipped woff2 matches the sha256 recorded with its source, and each licence file is shipped", () => {
    const f = loadCatalogue().fontSets[1]!; // fonts v1 (fonts v2's every face: tests/15)
    const keys = ["display", "text", "textBold"] as const;
    for (const k of keys) {
      const face = f.fonts[k];
      const bytes = readFileSync(join(ROOT, face.woff2));
      expect(createHash("sha256").update(bytes).digest("hex"), k).toBe(face.woff2Sha256);
      expect(bytes.subarray(0, 4).toString("latin1"), k).toBe("wOF2");
      expect(readFileSync(join(ROOT, face.licence), "utf8"), k).toMatch(/SIL Open Font License/);
      expect(face.sourceSha256, k).toMatch(/^[0-9a-f]{64}$/);
    }
    // The faces and source files Report-Engine pins (app/templates/base.py @ ba93a25ab).
    expect(keys.map((k) => [f.fonts[k].reportEngineName, f.fonts[k].sourceSha256])).toEqual([
      ["DMSerifDisplay-Regular", "8cc3643535edf039aa5d95440a8542735e9197e4f4b8d9303e980fefbf5ab616"],
      ["PublicSans-Regular", "b577e9bc9887284e90aae5ad0699689ce36b5cd96207efbec68f77f8aed88379"],
      ["PublicSans-Bold", "bddd96a0bcd49b292524b4beff57d770ce97482fb3f84b788959422e06b863a6"],
    ]);
  });
  it("canonical JSON writes keys in sorted order even when they look like integers (as Python's sort_keys does)", () => {
    expect(canonicalJson({ "32": 1, "100": 2, b: [3, { z: 1, a: null }], a: "é" })).toBe('{"100":2,"32":1,"a":"é","b":[3,{"a":null,"z":1}]}');
    expect(prettyJson({ "9": [], "10": {} })).toBe('{\n  "10": {},\n  "9": []\n}\n');
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(/finite/);
  });
});
