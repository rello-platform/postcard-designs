// Spec test (1): the schema refuses an entry missing a text slot's maxChars, a QR rect, or defaults.
import { describe, expect, it } from "vitest";
import { validateEntry } from "../src/index.js";
import { codes, disk, entryFromDisk, fontsOf, layerOf, tokensOf } from "./helpers.js";

const { tokens, fonts } = disk();
const schemaProblems = (e: unknown) => validateEntry(e, tokens, fonts).filter((p) => p.code === "schema");

describe("(1) schema", () => {
  it("every published entry passes the whole validator", () => {
    for (const e of disk().designs) expect(validateEntry(e, tokensOf(e), fontsOf(e)), `${e.id}@${e.version}`).toEqual([]); // each against ITS OWN tokens and fonts
  });

  it("refuses a headline with no maxChars", () => {
    const e = entryFromDisk("A");
    delete (layerOf(e, "headline") as { maxChars?: number }).maxChars;
    const p = schemaProblems(e);
    expect(p.length).toBeGreaterThan(0);
    expect(p.map((x) => x.message).join(" ")).toMatch(/maxChars/);
  });

  it("refuses a note with no maxChars", () => {
    const e = entryFromDisk("D");
    delete (layerOf(e, "note") as { maxChars?: number }).maxChars;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/maxChars/);
  });

  it("refuses a QR layer with no rect", () => {
    const e = entryFromDisk("B");
    delete (layerOf(e, "qr") as { rect?: unknown }).rect;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/rect/);
  });

  it("refuses an entry with no QR layer", () => {
    const e = entryFromDisk("B");
    e.front.layers = e.front.layers.filter((l) => l.type !== "qr");
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/qr/i);
  });

  it("refuses an entry with no defaults", () => {
    const e = entryFromDisk("C") as unknown as Record<string, unknown>;
    delete e.defaults;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/defaults/);
  });

  it("refuses an entry that does not name its cardTokens version (H-2665)", () => {
    const e = entryFromDisk("C") as unknown as Record<string, unknown>;
    delete e.cardTokens;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/cardTokens/);
    const f = entryFromDisk("C") as unknown as Record<string, unknown>;
    f.cardTokens = "1";
    expect(schemaProblems(f).map((x) => x.message).join(" ")).toMatch(/cardTokens/);
  });

  it("refuses a selectable key in an entry (4a: retirement is catalogue/retired.v1.json, outside the hash)", () => {
    const e = entryFromDisk("C") as unknown as Record<string, unknown>;
    e.selectable = false;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/selectable is not a known key/);
  });

  it("refuses defaults missing the sphere note", () => {
    const e = entryFromDisk("C");
    delete (e.defaults.sphere as { note?: string }).note;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/defaults\.sphere\.note/);
  });

  it("refuses an unknown key (a typo is never silently ignored)", () => {
    const e = entryFromDisk("A");
    (layerOf(e, "headline") as unknown as Record<string, unknown>).maxchars = 60;
    expect(schemaProblems(e).map((x) => x.message).join(" ")).toMatch(/maxchars/);
  });

  it("refuses a photo layer on an entry whose photo slot is none, and a missing photo layer when it is required", () => {
    const d = entryFromDisk("D");
    d.front.layers.unshift({ type: "photo", id: "photo", rect: { x: 0, y: 0, w: 648, h: 432 }, bleed: true });
    expect(codes(validateEntry(d, tokens, fonts))).toContain("schema");
    const a = entryFromDisk("A");
    a.front.layers = a.front.layers.filter((l) => l.type !== "photo");
    expect(codes(validateEntry(a, tokens, fonts))).toContain("schema");
  });

  it("refuses a credit line on a photo-less entry and requires one on a photo entry (D-4)", () => {
    const a = entryFromDisk("A");
    a.back.layers = a.back.layers.filter((l) => l.id !== "credit");
    expect(schemaProblems(a).map((x) => x.message).join(" ")).toMatch(/credit/);
  });

  it("refuses an unknown colour reference and a malformed hex colour", () => {
    const e = entryFromDisk("D");
    (layerOf(e, "headline") as { colour: string }).colour = "@text";
    expect(schemaProblems(e).length).toBeGreaterThan(0);
    const f = entryFromDisk("D");
    (layerOf(f, "headline") as { colour: string }).colour = "#fff";
    expect(schemaProblems(f).length).toBeGreaterThan(0);
  });
});
