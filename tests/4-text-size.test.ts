// Spec test (4): every text size >= 6 pt, credit and legal included.
// Mutation (spec): let a 5.9 pt credit through -> this file goes red.
import { describe, expect, it } from "vitest";
import { validateEntry } from "../src/index.js";
import { disk, entryFromDisk, layerOf, schema1 } from "./helpers.js";

const { tokens, fonts } = disk();
const small = (e: unknown) => validateEntry(e, tokens, fonts).filter((p) => p.code === "text_too_small").map((p) => p.where);

describe("(4) no printed text below 6 pt", () => {
  it("every size in every published entry is >= tokens.type.minPt = 6 (read directly)", () => {
    expect(tokens.type.minPt).toBe(6);
    let sizes = 0;
    // Entry schema 1 (A-D); schema 2's sizes (labels and data too) are read directly in tests/15.
    for (const e of schema1(disk().designs))
      for (const l of [...e.front.layers, ...e.back.layers]) {
        if (l.type === "text" || l.type === "sender") {
          expect(l.minPt, `${e.id} ${l.id}`).toBeGreaterThanOrEqual(6);
          expect(l.maxPt, `${e.id} ${l.id}`).toBeGreaterThanOrEqual(l.minPt);
          sizes++;
        }
        if (l.type === "qr") {
          expect(l.caption!.pt, `${e.id} qr caption`).toBeGreaterThanOrEqual(6);
          sizes++;
        }
      }
    expect(sizes).toBeGreaterThan(20);
  });

  it("the credit line is exactly 6 pt (D-4) on every photo entry", () => {
    for (const id of ["A", "B", "C"]) {
      const c = layerOf(entryFromDisk(id), "credit") as { minPt: number; maxPt: number };
      expect([c.minPt, c.maxPt]).toEqual([6, 6]);
    }
  });

  it("refuses a 5.9 pt credit", () => {
    const e = entryFromDisk("A");
    Object.assign(layerOf(e, "credit"), { minPt: 5.9, maxPt: 5.9 });
    expect(small(e)).toEqual(["A@1 back credit"]);
  });

  it("refuses a legal line that may shrink to 5.5 pt", () => {
    const e = entryFromDisk("B");
    Object.assign(layerOf(e, "legal"), { minPt: 5.5 });
    expect(small(e)).toEqual(["B@1 back legal"]);
  });

  it("refuses a headline that may shrink below 6 pt, and a 5.9 pt QR caption", () => {
    const e = entryFromDisk("D");
    Object.assign(layerOf(e, "headline"), { minPt: 5.5 });
    (layerOf(e, "qr") as { caption: { pt: number } }).caption.pt = 5.9;
    expect(small(e).sort()).toEqual(["D@1 front headline", "D@1 front qr caption"]);
  });
});
