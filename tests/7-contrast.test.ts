// Spec test (7): each colour set's ink vs background >= 4.5:1; and every text layer's colour against each solid colour
// it can be drawn on (a fill, a photo's fallback colour, the card stock) >= 4.5:1.
import { describe, expect, it } from "vitest";
import { contrastRatio, validateEntry } from "../src/index.js";
import { disk, entryFromDisk, layerOf } from "./helpers.js";

const { tokens, fonts } = disk();
const low = (e: unknown) => validateEntry(e, tokens, fonts).filter((p) => p.code === "contrast").map((p) => p.where);

describe("(7) contrast", () => {
  it("the contrast function gives WCAG's known values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 6);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 6);
    expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.478, 2);
    expect(contrastRatio("#767676", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
  });

  it("every colour set of every published entry: ink vs bg >= 4.5 (read directly)", () => {
    let n = 0;
    for (const e of disk().designs)
      for (const c of e.colourSets) {
        expect(contrastRatio(c.ink, c.bg), `${e.id} ${c.id}`).toBeGreaterThanOrEqual(4.5);
        n++;
      }
    expect(n).toBe(29); // A-D at v1 and again at v2: 3 colour sets each for D, 1 for the others, twice; E-J one each, at v1 and v2; E-H and J at v3
  });

  it("refuses a colour set whose ink is too close to its background", () => {
    const e = entryFromDisk("D");
    e.colourSets[1]!.ink = "#A0A8A0";
    expect(low(e)).toContain("D@1 colour set sage");
  });

  it("refuses words in a fixed colour on a fill too close to it", () => {
    const e = entryFromDisk("C");
    (layerOf(e, "headline") as { colour: string }).colour = "#E0D8C8";
    expect(low(e)).toContain("C@1 front headline (standard)");
  });

  it("refuses white words over a photo whose fallback colour is light (the photo may be left out)", () => {
    const e = entryFromDisk("A");
    if (e.photoSlot.mode === "none") throw new Error("A has a photo slot");
    e.photoSlot.fallbackColour = "#C9D3C4";
    expect(low(e)).toContain("A@1 front headline (standard)");
  });

  it("refuses back words too pale for the white card stock", () => {
    const e = entryFromDisk("B");
    (layerOf(e, "legal") as { colour: string }).colour = "#B0B0B0";
    expect(low(e)).toContain("B@1 back legal (standard)");
  });
});
