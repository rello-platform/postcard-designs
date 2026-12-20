// AUDIT 160 fix 1b, HA-4154 (KA 1524 ruling, 2026-12-20, shape (b)): a low back slot never prints a ZIP that a FILL brings in.
// After the fills are put in, the printed words carry a ZIP when one of these appears as a whole token:
//   1. the mailing's own ZIP fill, when one is supplied;
//   2. a two-letter US state abbreviation, one space, then 5 digits (optionally -4): "UT 84070", "UT 84070-1234";
//   3. any 5-digit-hyphen-4-digit run: "84070-1234".
// A bare 5-digit run (a house or unit number) is not a ZIP after the fills. checkWords' rule for typed words is unchanged.
// Outcome: that field prints its default (why "refused"); the card prints; nothing is held.

import { describe, expect, it } from "vitest";
import { checkWords, printedWords } from "../src/index.js";
import type { DesignEntry, FillValues, TextLayer } from "../src/types.js";
import { disk, tokensOf } from "./helpers.js";

const entry = (id: string, v: number) => disk().designs.find((d) => d.id === id && d.version === v)!;
const OLD = () => ["A", "B", "C", "D"].map((i) => entry(i, 2));
const NEW = () => ["E", "F", "G", "H", "I", "J"].map((i) => entry(i, 1));
type Field = Parameters<typeof printedWords>[2];

/** Every back text slot of the entry reaching below its tokens' zipRule line (credit is the engine's, not words). */
const lowSlots = (e: DesignEntry): TextLayer[] => {
  const rule = tokensOf(e).zipRule;
  if (!rule) return [];
  return e.back.layers.filter((l): l is TextLayer => l.type === "text" && l.slot !== "credit" && l.slot !== "legal" && l.rect.y + l.rect.h > rule.belowY);
};
const fieldOf = (l: TextLayer) => (l.slot === "words" ? l.field! : l.slot) as Field;
const print = (e: DesignEntry, field: Field, text: string, values: FillValues) => printedWords(e, "farm", field, text, values);

const CARRY: Array<[string, string, FillValues]> = [
  ["rule 2, the auditor's F point3 street", "{street}", { street: "10 Main St, Sandy UT 84070" }],
  ["rule 2 with ZIP+4", "{street}", { street: "10 Main St, Sandy UT 84070-1234" }],
  ["rule 3, a ZIP+4 with no state", "{street}", { street: "12 Elm St, Draper 84020-1234" }],
  ["rule 1, the mailing's own ZIP fill in the street", "{street}", { street: "1 Oak Ln 84121", zip: "84121" }],
  ["rule 1 in a sentence beside other words", "See {street} soon.", { street: "1 Oak Ln Unit 84121", zip: "84121" }],
  // HA-4165 (KA 1524, it governs HA-4154's wording): the state code counts in either case, so "ut 84070" moved here from KEEP
  ["rule 2 in lower case (HA-4165)", "{street}", { street: "10 Main St ut 84070" }],
];
const KEEP: Array<[string, string, FillValues]> = [
  ["a 5-digit house and unit number (the existing A-D vector's street)", "{street}", { street: "14820 W Sample Ridge Mountain View Dr Unit 12000" }],
  ["a Utah grid address", "{street}", { street: "14820 S 2700 W" }],
  ["a bare 5-digit run that is not the mailing's ZIP", "{street}", { street: "1 Oak Ln 84121", zip: "84070" }],
  ["not a whole token: the letters run into the state", "{street}", { street: "10 Main St XUT 84070" }],
  ["not a whole token: six digits", "{street}", { street: "10 Main St UT 840701" }],
  ["not a ZIP+4: 5-3 digits", "{street}", { street: "10 Main St 84070-123" }],
];

describe("HA-4154 (b): what a fill brings into a low slot", () => {
  it("the auditor's case: F point3 '{street}' with 'Sandy UT 84070' prints point3's default", () => {
    const f = entry("F", 1);
    expect(checkWords(f, "point3", "{street}").ok).toBe(true);
    const p = print(f, "point3", "{street}", { street: "10 Main St, Sandy UT 84070" });
    expect([p.words, p.why, p.text]).toEqual(["default_used", "refused", f.defaults.farm.point3]);
  });

  it("every low slot of A@2-D@2 and E-J: each ZIP shape a fill brings in prints the slot's default, never the ZIP", () => {
    let n = 0;
    for (const e of [...OLD(), ...NEW()]) {
      for (const l of lowSlots(e)) {
        const field = fieldOf(l);
        for (const [name, text, values] of CARRY) {
          const p = print(e, field, text, values);
          n++;
          expect([e.id, field, name, p.words, p.why], p.text).toEqual([e.id, field, name, "default_used", "refused"]);
          expect(p.text).not.toMatch(/84070|84020-1234|84121/);
        }
      }
    }
    // 13 low words slots (the four A@2-D@2 notes and nine of E-J's) x 6 shapes: none is skipped
    expect(n).toBe(13 * CARRY.length);
  });

  it("every low slot: a bare 5-digit run, a lower-case or run-in state, six digits or 5-3 digits print as sent", () => {
    let asSent = 0;
    const others: unknown[][] = [];
    for (const e of [...OLD(), ...NEW()]) {
      for (const l of lowSlots(e)) {
        const field = fieldOf(l);
        for (const [name, text, values] of KEEP) {
          const p = print(e, field, text, values);
          // never refused for a ZIP; a street too wide for a narrow slot is the existing drop rule, not this one
          expect([e.id, field, name, p.why === "refused"]).toEqual([e.id, field, name, false]);
          if (p.words === "as_sent") asSent++;
          else others.push([e.id, field, name, p.words, p.why]);
        }
      }
    }
    // HA-4174: exact, not "> 40". 74 of the 78 print as sent; the other four are the 48-character street in a narrow CTA slot,
    // the existing drop rule (does_not_fit), never the ZIP rule. A new refusal or a wider drop moves one of these lines.
    const WIDE = "a 5-digit house and unit number (the existing A-D vector's street)";
    expect(others).toEqual([["E", "backCtaLead", WIDE, "default_used", "does_not_fit"], ["E", "backCta", WIDE, "default_used", "does_not_fit"],
      ["H", "backCtaLead", WIDE, "default_used", "does_not_fit"], ["I", "backCtaLead", WIDE, "default_used", "does_not_fit"]]);
    expect([asSent, asSent + others.length]).toEqual([74, 13 * KEEP.length]);
  });

  it("the existing A@2 vector's note with that street still prints as sent (no existing A-D vector moves)", () => {
    const p = print(entry("A", 2), "note", "Hi {first name}, your {street} home has its own free page with what's on record for it. Scan the front to see it.",
      { firstName: "Testfirstabcdefghijklmno", street: "14820 W Sample Ridge Mountain View Dr Unit 12000", zip: "84121" });
    expect([p.words, p.why]).toEqual(["as_sent", null]);
  });

  it("every state abbreviation the rule reads is caught, and the state must be a whole token", () => {
    const f = entry("F", 1);
    for (const st of ["AL", "AK", "AZ", "CA", "DC", "NY", "OR", "UT", "WY", "PR", "GU", "VI", "AE"]) {
      expect([st, print(f, "point3", "{street}", { street: `1 Main St, Town ${st} 84070` }).why]).toEqual([st, "refused"]);
    }
    for (const either of ["Ut", "ut", "uT"]) { // HA-4165: either case counts ("Ut" was a not-state control before the ruling)
      expect([either, print(f, "point3", "{street}", { street: `1 Main St ${either} 84070` }).why]).toEqual([either, "refused"]);
    }
    for (const notState of ["ZZ", "UK", "zz"]) {
      expect([notState, print(f, "point3", "{street}", { street: `1 Main St ${notState} 84070` }).why]).toEqual([notState, null]);
    }
  });

  it("the legal words: a brokerage that brings 'UT 84070' never prints it; a 5-digit licence number prints as sent", () => {
    for (const e of [...OLD(), ...NEW()]) {
      const legal = "{agent name}, real estate agent with {brokerage}. License #{number}. Equal Housing Opportunity.";
      const zipped = printedWords(e, "farm", "legal", legal, { agentName: "Avery Sample", brokerage: "Summit Realty UT 84070", licenseNumber: "SA-1" });
      expect([e.id, zipped.words, zipped.why]).toEqual([e.id, "default_used", "refused"]);
      expect(zipped.text).not.toContain("84070");
      const lic = printedWords(e, "farm", "legal", legal, { agentName: "Avery Sample", brokerage: "Summit Realty", licenseNumber: "84070" });
      expect([e.id, lic.words, lic.text.includes("84070")]).toEqual([e.id, "as_sent", true]);
    }
  });

  it("controls: on the picture side a fill's ZIP prints as sent; A@1 (tokens v1, no rule) prints as before", () => {
    const h = entry("H", 1);
    const head = printedWords(h, "farm", "headline", "Near {street}", { street: "10 Main St, Sandy UT 84070" });
    expect([head.words, head.text]).toEqual(["as_sent", "Near 10 Main St, Sandy UT 84070"]);
    expect(print(entry("A", 1), "note", "Hi, see {street}.", { street: "10 Main St, Sandy UT 84070" }).words).toBe("as_sent");
  });

  it("checkWords' typed rule is unchanged: a typed bare 5-digit run in a low slot is still refused", () => {
    const c = checkWords(entry("F", 1), "point3", "Call 84070");
    expect(c.problems.map((p) => p.code)).toContain("zip_low");
  });
});
