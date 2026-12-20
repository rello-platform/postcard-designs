// U-10 prerequisite (KA 1494, Kelly 2026-12-19): the USPS clear zones on every message side, as NEW versions.
//   - tokens v2 = v1 + the USPS barcode strip in the message side's noArtZones + the 2.75 in line (zipRule) the ZIP rule reads;
//   - A@2-D@2 (cardTokens 2) = A@1-D@1 with the divider stopped above the strip; A@1-D@1 are untouched and drawn with v1;
//   - every message-side layer is checked against ITS OWN tokens' noArtZones;
//   - a message-side text slot reaching below the line may not carry {zip}, a typed 5-digit ZIP or "XX 12345": refused at save
//     by checkWords (a words check like the length check; printedWords never refuses a card);
//   - A@1-D@1 are retired from the picker (a fix, not a removal: KA 1494), keeping their sha so old approvals still print.
import { describe, expect, it } from "vitest";
import {
  checkWords,
  entry,
  entrySha256,
  isSelectable,
  layoutPoints,
  loadCatalogue,
  printedWords,
  rectOf,
  tokensFor,
  validateEntry,
} from "../src/index.js";
import { checkWordsWith } from "../src/words.js";
import type { DesignEntry, Rect, TextLayer, Tokens } from "../src/types.js";
import { codes, disk, entryFromDisk, layerOf, readJson, tokensOf } from "./helpers.js";

const ZIP_MESSAGE = "ZIP codes go on the front or the top of the back: the post office reads the lower back for addresses.";
const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const IDS = ["A", "B", "C", "D"];
const { fonts } = disk();
const v1 = disk().tokenSets[1]!;
const v2 = disk().tokenSets[2]!;

describe("tokens v2: v1 plus the USPS barcode strip and the 2.75 in line", () => {
  it("carries the strip: the bottom 0.625 in, from 4.75 in in from the right edge, on the message side", () => {
    const names = v2.noArtZones.back.map((z) => z.name);
    expect(names).toEqual(["stannpAddressAndIndicia", "uspsBarcodeClearStrip"]);
    const strip = v2.noArtZones.back[1]!.rect;
    expect(strip).toEqual({ x: 306, y: 387, w: 342, h: 45 });
    expect(strip.x).toBeCloseTo(648 - 4.75 * 72, 9);
    expect(strip.y).toBeCloseTo(432 - 0.625 * 72, 9);
    expect(strip.x + strip.w).toBe(648);
    expect(strip.y + strip.h).toBe(432);
    expect(v2.noArtZones.back[0]).toEqual(v1.noArtZones.back[0]); // Stannp's box is kept as it was
  });

  it("carries the ZIP line: no state or ZIP lower than 2.75 in from the bottom, y 234 on the trim, with the refusal's words", () => {
    expect(v2.zipRule?.belowY).toBe(234);
    expect(v2.zipRule!.belowY).toBeCloseTo(432 - 2.75 * 72, 9);
    expect(v2.zipRule!.message).toBe(ZIP_MESSAGE);
  });

  it("is v1 with nothing else changed (published tokens are never edited; v2 is a new file)", () => {
    expect(v2.cardTokens).toBe(2);
    const without = (t: Tokens, ...keys: string[]) => Object.fromEntries(Object.entries(t).filter(([k]) => !keys.includes(k)));
    expect(without(v2, "cardTokens", "noArtZones", "zipRule")).toEqual(without(v1, "cardTokens", "noArtZones"));
    expect(v1.zipRule).toBeUndefined(); // v1 is the published file: no rule, no strip
    expect(v1.noArtZones.back.length).toBe(1);
  });
});

describe("A@2-D@2: the same designs with the divider stopped above the strip", () => {
  for (const id of IDS) {
    it(`${id}@2 is ${id}@1 with cardTokens 2 and a divider that ends at y 381`, () => {
      const one = entryFromDisk(id, 1), two = entryFromDisk(id, 2);
      expect(two.cardTokens).toBe(2);
      expect(one.cardTokens).toBe(1);
      const div = layerOf(two, "divider") as { rect: Rect };
      expect(div.rect.y + div.rect.h).toBeLessThanOrEqual(381);
      expect(div.rect.y).toBe((layerOf(one, "divider") as { rect: Rect }).rect.y); // starts where it did
      // everything else is the same bytes
      const strip = (e: DesignEntry) => JSON.parse(JSON.stringify({ ...e, version: 0, cardTokens: 0, back: { layers: e.back.layers.filter((l) => l.id !== "divider") } }));
      expect(strip(two)).toEqual(strip(one));
      expect((layerOf(two, "divider") as { colour: string }).colour).toBe((layerOf(one, "divider") as { colour: string }).colour);
    });
  }

  it("every message-side layer of each entry is clear of ITS OWN tokens' noArtZones (read directly)", () => {
    let n = 0;
    for (const e of disk().designs) {
      const zones = tokensOf(e).noArtZones.back.map((z) => z.rect);
      for (const l of e.back.layers) {
        const r = rectOf(l); // a QR code's tile, a stroke's box, a picture with its ring
        for (const z of zones) expect(hit(r, z), `${e.id}@${e.version} back ${l.id} on a no-art zone of tokens v${e.cardTokens}`).toBe(false);
        n++;
      }
    }
    expect(n).toBeGreaterThan(50);
  });

  it("A@2-D@2 are clear of the strip itself; A@1-D@1's dividers did run into it (why v2 exists), and are not asserted against it", () => {
    const strip = v2.noArtZones.back[1]!.rect;
    for (const id of IDS) {
      for (const l of entryFromDisk(id, 2).back.layers) expect(hit(rectOf(l), strip), `${id}@2 ${l.id}`).toBe(false);
      expect(hit((layerOf(entryFromDisk(id, 1), "divider") as { rect: Rect }).rect, strip), `${id}@1 divider`).toBe(true);
      // A@1 is valid against ITS tokens (v1 has no strip) and is refused if drawn with v2's: the rule is per entry
      expect(validateEntry(entryFromDisk(id, 1), v1, fonts), `${id}@1 with v1`).toEqual([]);
      expect(validateEntry(entryFromDisk(id, 2), v2, fonts), `${id}@2 with v2`).toEqual([]);
    }
  });

  it("the validator refuses a v2 layer that touches the strip, and a v2 entry on the strip's edge is fine", () => {
    for (const id of IDS) {
      const e = entryFromDisk(id, 2);
      const d = layerOf(e, "divider") as { rect: Rect };
      d.rect = { ...d.rect, h: 390 }; // the v1 height: y 21 to 411
      expect(validateEntry(e, v2, fonts).filter((p) => p.code === "in_no_art_zone").map((p) => p.where), id).toEqual([`${id}@2 back divider`]);
      d.rect = { ...d.rect, h: 366 }; // ends exactly at 387: touching edges do not intersect
      expect(codes(validateEntry(e, v2, fonts)), id).toEqual([]);
      d.rect = { ...d.rect, h: 366.01 };
      expect(codes(validateEntry(e, v2, fonts)), id).toEqual(["in_no_art_zone"]);
    }
  });

  it("an entry whose cardTokens names no tokens file is refused by the loader's own lookup", () => {
    expect(tokensFor(1)?.cardTokens).toBe(1);
    expect(tokensFor(2)?.cardTokens).toBe(2);
    expect(tokensFor(3)?.cardTokens).toBe(3);
    expect(tokensFor(4)).toBeNull();
  });
});

describe("the picker: A@1-D@1 retired, A@2-D@2 offered; old approvals still resolve and print", () => {
  it("the retired list names A@1-D@1, and isSelectable follows it", () => {
    expect(readJson<{ retired: string[] }>("catalogue/retired.v1.json").retired.slice(0, 4)).toEqual(["A@1", "B@1", "C@1", "D@1"]); // E@1-J@1 follow (tests/19)
    for (const id of IDS) {
      expect(isSelectable(entry(id, 1)!), `${id}@1`).toBe(false);
      expect(isSelectable(entry(id, 2)!), `${id}@2`).toBe(true);
    }
    expect(loadCatalogue().designs.filter((d) => isSelectable(d)).map((d) => `${d.id}@${d.version}`)).toEqual(["A@2", "B@2", "C@2", "D@2", "I@2", "E@3", "F@3", "G@3", "H@3", "J@3"]); // E@2-J@2 replaced E@1-J@1 in v0.4.0 (tests/19); E@3-H@3 and J@3 replace theirs in v0.5.0 (tests/20)
  });

  it("an approval pinned to A@1-D@1 still matches its sha and prints with the v1 tokens (the strip is not applied to it)", () => {
    const lock = disk().lock;
    for (const id of IDS) {
      const e = entry(id, 1)!;
      expect(entrySha256(e), `${id}@1 sha`).toBe(lock.entries[`${id}@1`]);
      expect(layoutPoints(e).noArtZones.back.length, `${id}@1 zones`).toBe(1);
      expect(layoutPoints(entry(id, 2)!).noArtZones.back.length, `${id}@2 zones`).toBe(2);
      const w = printedWords(e, "farm", "note", "Hi {first name}, your {street} home. Call {zip}.", { firstName: "Testfirst", street: "1482 E Sample Ridge Dr", zip: "84121" });
      expect(w.words, `${id}@1 prints as sent`).toBe("as_sent");
      expect(w.text).toContain("84121");
    }
  });

  it("A@1-D@1's published bytes are what v0.1.0 published (sha lines and tokens v1)", () => {
    const published: Record<string, string> = {
      "A@1": "44f240a9b6c990152be6a15bebb929b567e3c2bb639dfea193bf6390b18dacb1",
      "B@1": "79d28ead16999467b0fa75a1901ea2286372199b7d0765e23a3026e1f920bd93",
      "C@1": "289a1b50587110190eeaceb7faedd82ccc18ae393c50a46e526252e85a8c154d",
      "D@1": "c15886c49cdec8eb0d9edf1dbd7cac7c58ac48df4ba623b67e153ed3624a9f04",
    };
    for (const [k, sha] of Object.entries(published)) expect(disk().lock.entries[k], k).toBe(sha);
    expect(disk().lock.files["catalogue/tokens.v1.json"]).toBe("51b1aca728040b6fcacea3d403aac97df17b9501206dbf9f043f08afc0242254");
  });
});

describe("the ZIP rule (data-driven: a message-side text slot reaching below tokens.zipRule.belowY)", () => {
  const A2 = () => entry("A", 2)!;
  const refused = (e: DesignEntry, field: "headline" | "note" | "legal", text: string) => {
    const r = checkWords(e, field, text);
    return r.problems.filter((p) => p.code === "zip_low");
  };

  it("refuses {zip} in the A@2 note, whose slot ends at y 252, with the ruling's exact words", () => {
    const p = refused(A2(), "note", "Hi {first name}, see {zip} homes.");
    expect(p.length).toBe(1);
    expect(p[0]!.message).toBe(ZIP_MESSAGE);
    expect(p[0]!.detail).toBe("{zip}");
    expect(checkWords(A2(), "note", "Hi {first name}, see {zip} homes.").ok).toBe(false);
  });

  it("refuses a typed 5-digit ZIP and 'XX 12345' in the note, the legal words, whichever way they are typed", () => {
    for (const t of ["Homes near 84121 are moving.", "Homes in Salt Lake City, UT 84121.", "UT 84121", "Call about 84121-1234 today", "Zip:84121.", "(84121)"]) {
      const p = refused(A2(), "note", t);
      expect(p.length, t).toBe(1);
      expect(p[0]!.message, t).toBe(ZIP_MESSAGE);
    }
    expect(refused(A2(), "legal", "Jane Agent, 1 Sample Ridge Rd, Salt Lake City, UT 84101.").length).toBe(1);
  });

  it("does not refuse what is not a ZIP: 4, 6 and 9 digit runs, a phone number, a licence number, letters", () => {
    for (const t of ["Since 2019 we sold 1234 homes.", "Call 801-555-0123.", "I have sold 123456 things.", "ID 841211234 here.", "License 12345678-SA00.", "State UT here."]) {
      expect(refused(A2(), "note", t), t).toEqual([]);
    }
  });

  it("accepts the same words on the front (the headline) and in a note the rule does not reach", () => {
    expect(checkWords(A2(), "headline", "Homes near 84121 and {zip}, UT 84121").problems.filter((p) => p.code === "zip_low")).toEqual([]);
    expect(checkWords(A2(), "headline", "See the {zip} homes").ok).toBe(true);
    expect(checkWords(A2(), "note", "Hi {first name}, your {street} home has a page.").ok).toBe(true);
  });

  it("A@1-D@1 are on tokens v1, which carries no rule: the same words are accepted on them (published behaviour unchanged)", () => {
    for (const id of IDS) {
      expect(checkWords(entry(id, 1)!, "note", "Hi {first name}, see {zip} homes in UT 84121.").ok, id).toBe(true);
    }
  });

  it("applies to B@2, C@2 and D@2 too (one rule from the tokens, not per design)", () => {
    for (const id of ["B", "C", "D"]) expect(refused(entry(id, 2)!, "note", "UT 84121").length, id).toBe(1);
  });

  it("reads each slot's own rect against the line: bottom at 234 is fine, past it is refused (y > 234)", () => {
    const at = (bottom: number) => {
      const e = entryFromDisk("A", 2);
      const n = layerOf(e, "note") as TextLayer;
      n.rect = { ...n.rect, h: bottom - n.rect.y };
      return checkWordsWith(e, "note", "Hi {first name}, see {zip}.", v2, fonts).problems.filter((p) => p.code === "zip_low").length;
    };
    expect(at(200)).toBe(0);
    expect(at(234)).toBe(0);
    expect(at(234.01)).toBe(1);
    expect(at(252)).toBe(1);
  });

  it("reads the LINE from the tokens: moved to 2.5 in (y 252) the A@2 note, ending at 252, is no longer refused", () => {
    const moved: Tokens = JSON.parse(JSON.stringify(v2));
    moved.zipRule!.belowY = 252;
    expect(checkWordsWith(entryFromDisk("A", 2), "note", "see {zip}", moved, fonts).problems.filter((p) => p.code === "zip_low")).toEqual([]);
    expect(checkWordsWith(entryFromDisk("A", 2), "note", "see {zip}", v2, fonts).problems.filter((p) => p.code === "zip_low").length).toBe(1);
  });

  it("applies to message-side slots only: a FRONT text slot reaching the bottom of the card is never refused", () => {
    const e = entryFromDisk("A", 2);
    const h = layerOf(e, "headline") as TextLayer;
    h.rect = { ...h.rect, y: 300, h: 100 };
    expect(checkWordsWith(e, "headline", "UT 84121 and {zip}", v2, fonts).problems.filter((p) => p.code === "zip_low")).toEqual([]);
  });

  it("reads the words as the fill rule prints them with fills missing: '8412{first name}1' prints 84121 when the name is missing", () => {
    expect(refused(A2(), "note", "Code 8412{first name}1 here").length).toBe(1);
    expect(refused(A2(), "note", "Code 8412{street}1 here").length).toBe(1);
  });

  it("names it once per distinct thing, and sits beside the other problems (a too-long note with a ZIP has both)", () => {
    const r = checkWords(A2(), "note", `${"word ".repeat(70)}84121 {zip} 84121`);
    expect(r.problems.map((p) => p.code).sort()).toEqual(["too_long", "zip_low", "zip_low"]);
    expect(r.problems.filter((p) => p.code === "zip_low").map((p) => p.detail).sort()).toEqual(["84121", "{zip}"]);
  });

  it("is a words check, never a hold: a refused note prints the entry's default at render, and the card prints", () => {
    const w = printedWords(A2(), "farm", "note", "Homes near 84121 are moving.", { firstName: "Testfirst", street: "1482 E Sample Ridge Dr", zip: "84121" });
    expect(w.words).toBe("default_used");
    expect(w.why).toBe("refused");
    expect(w.text).toBe("Hi, your home has its own free page with what's on record for it. Scan the front to see it."); // the default, every fill missing
    expect(w.text).not.toMatch(/[0-9]{5}/);
  });

  it("no default words of any entry hold {zip} or a typed ZIP (so a low slot's default needs no change)", () => {
    for (const e of loadCatalogue().designs) {
      for (const kind of ["farm", "sphere"] as const) for (const f of ["headline", "note"] as const) expect(e.defaults[kind][f], `${e.id}@${e.version} ${kind} ${f}`).not.toMatch(/\{zip\}|[0-9]{5}/);
    }
  });
});
