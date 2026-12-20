// Spec test (9): emit-canonical re-emits the committed bytes (no hand-formatted JSON), and the generated data module
// is exactly what the JSON files produce.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalFiles, checkCanonical, prettyFor } from "../scripts/emit-canonical.js";
import { ROOT } from "./helpers.js";

describe("(9) canonical JSON", () => {
  it("every canonical file and the generated module re-emit byte for byte", () => {
    expect(checkCanonical()).toEqual([]);
  });

  it("covers every JSON file the package ships", () => {
    expect(canonicalFiles.slice().sort()).toEqual([
      "catalogue/designs.json",
      "catalogue/fonts.v1.json",
      "catalogue/fonts.v2.json",
      "catalogue/retired.v1.json",
      "catalogue/tokens.v1.json",
      "catalogue/tokens.v2.json",
      "catalogue/tokens.v3.json",
      "catalogue/upload-zones.v1.json",
      "published.lock.json",
      "vectors/fill.json",
      "vectors/final.json",
      "vectors/fit.json",
      "vectors/sanitize.json",
    ]);
  });

  it("a hand-formatted file is not canonical (the check can see a difference)", () => {
    const real = readFileSync(join(ROOT, "catalogue/tokens.v1.json"), "utf8");
    const hand = real.replace('"cardTokens": 1,', '"cardTokens":  1,');
    expect(hand).not.toBe(real);
    expect(prettyFor(hand)).toBe(real);
    expect(prettyFor(hand)).not.toBe(hand);
  });
});
