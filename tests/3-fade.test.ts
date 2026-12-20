// Spec test (3): every text layer placed over a photo layer has a fade between them (that covers it).
// Mutation (spec): drop the fade check -> this file goes red on the fade-less fixtures.
import { describe, expect, it } from "vitest";
import { validateEntry } from "../src/index.js";
import type { Layer, Rect } from "../src/types.js";
import { codes, disk, entryFromDisk, schema1 } from "./helpers.js";

const { tokens, fonts } = disk();
const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const covers = (o: Rect, i: Rect) => o.x <= i.x && o.y <= i.y && o.x + o.w >= i.x + i.w && o.y + o.h >= i.y + i.h;
const isWords = (l: Layer) => l.type === "text" || l.type === "sender";

describe("(3) words over a photo sit over a fade", () => {
  it("in every published entry, each text or sender layer over a photo has a covering fade between them (read directly)", () => {
    let checked = 0;
    // Entry schema 1 (A-D); schema 2's rule (a fade or a covering fill) is read directly in tests/15.
    for (const e of schema1(disk().designs)) {
      const layers = e.front.layers;
      layers.forEach((l, i) => {
        if (!isWords(l)) return;
        const r = (l as { rect: Rect }).rect;
        const photoIdx = layers.findIndex((p, j) => j < i && p.type === "photo" && intersects(p.rect, r));
        if (photoIdx < 0) return;
        checked++;
        const fade = layers.find((f, j) => j > photoIdx && j < i && f.type === "fade" && covers(f.rect, r));
        expect(fade, `${e.id}@${e.version} ${l.id}`).toBeDefined();
      });
    }
    // A: headline + sender; C: sender; at v1 and again at v2. Known hits, so a scan that finds nothing is not read as clean.
    expect(checked).toBe(6);
  });

  it("refuses A with its top fade removed (the headline is over the bare photo)", () => {
    const e = entryFromDisk("A");
    e.front.layers = e.front.layers.filter((l) => l.id !== "fadeTop");
    const p = validateEntry(e, tokens, fonts).filter((x) => x.code === "fade_missing");
    expect(p.map((x) => x.where)).toEqual(["A@1 front headline"]);
  });

  it("refuses C with its bottom fade removed (the sender is over the bare photo)", () => {
    const e = entryFromDisk("C");
    e.front.layers = e.front.layers.filter((l) => l.id !== "fadeBottom");
    expect(validateEntry(e, tokens, fonts).filter((x) => x.code === "fade_missing").map((x) => x.where)).toEqual(["C@1 front sender"]);
  });

  it("refuses a fade drawn under the photo (wrong order)", () => {
    const e = entryFromDisk("A");
    const fade = e.front.layers.find((l) => l.id === "fadeTop")!;
    e.front.layers = [fade, ...e.front.layers.filter((l) => l.id !== "fadeTop")];
    expect(codes(validateEntry(e, tokens, fonts))).toContain("fade_missing");
  });

  it("refuses a fade that does not cover the whole text rect", () => {
    const e = entryFromDisk("A");
    const fade = e.front.layers.find((l) => l.id === "fadeTop") as { rect: Rect };
    fade.rect = { ...fade.rect, h: 100 };
    expect(codes(validateEntry(e, tokens, fonts))).toContain("fade_missing");
  });

  it("does not ask for a fade where words are not over a photo (B's headline on its panel, D)", () => {
    for (const id of ["B", "D"]) expect(codes(validateEntry(entryFromDisk(id), tokens, fonts))).not.toContain("fade_missing");
  });
});
