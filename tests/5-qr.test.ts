// Spec test (5): every QR rect >= 0.9 in square, inside the safe inset, with room for 4 quiet modules, on white.
import { describe, expect, it } from "vitest";
import { validateEntry } from "../src/index.js";
import type { QrLayer } from "../src/types.js";
import { disk, entryFromDisk, layerOf } from "./helpers.js";

const { tokens, fonts } = disk();
const qrCodes = (e: unknown) => validateEntry(e, tokens, fonts).map((p) => p.code).filter((c) => c.startsWith("qr_") || c === "outside_safe");

describe("(5) the QR code", () => {
  it("in every published entry: square, >= 0.9 in, quiet zone of 4 of the largest modules, white tile, inside the safe inset (read directly)", () => {
    const g = tokens.geometry;
    for (const e of disk().designs) {
      const q = layerOf(e, "qr") as QrLayer;
      const r = q.rect, t = q.tile.rect;
      expect(r.w, e.id).toBe(r.h);
      expect(r.w, e.id).toBeGreaterThanOrEqual(0.9 * 72);
      // The largest module is the code's side over the fewest modules a QR code has (version 1 = 21).
      const qz = (4 * r.w) / 21;
      expect(r.x - t.x, e.id).toBeGreaterThanOrEqual(qz);
      expect(r.y - t.y, e.id).toBeGreaterThanOrEqual(qz);
      expect(t.x + t.w - (r.x + r.w), e.id).toBeGreaterThanOrEqual(qz);
      expect(q.caption.rect.y, e.id).toBeGreaterThanOrEqual(r.y + r.h + qz);
      expect(q.tile.colour, e.id).toBe("#FFFFFF");
      expect(t.x, e.id).toBeGreaterThanOrEqual(g.safeInset);
      expect(t.y, e.id).toBeGreaterThanOrEqual(g.safeInset);
      expect(t.x + t.w, e.id).toBeLessThanOrEqual(g.trimW - g.safeInset);
      expect(t.y + t.h, e.id).toBeLessThanOrEqual(g.trimH - g.safeInset);
    }
  });

  it("refuses a code smaller than 0.9 in", () => {
    const e = entryFromDisk("A");
    const q = layerOf(e, "qr") as QrLayer;
    q.rect = { ...q.rect, w: 64, h: 64 };
    expect(qrCodes(e)).toContain("qr_too_small");
  });

  it("refuses a code that is not square", () => {
    const e = entryFromDisk("A");
    const q = layerOf(e, "qr") as QrLayer;
    q.rect = { ...q.rect, w: 73 };
    expect(qrCodes(e)).toContain("qr_not_square");
  });

  it("refuses a quiet zone thinner than 4 modules on any side", () => {
    for (const side of ["left", "top", "right", "bottom"] as const) {
      const e = entryFromDisk("D");
      const q = layerOf(e, "qr") as QrLayer;
      if (side === "left") q.tile.rect = { ...q.tile.rect, x: q.tile.rect.x + 1, w: q.tile.rect.w - 1 };
      if (side === "top") q.tile.rect = { ...q.tile.rect, y: q.tile.rect.y + 1, h: q.tile.rect.h - 1 };
      if (side === "right") q.tile.rect = { ...q.tile.rect, w: q.tile.rect.w - 1 };
      if (side === "bottom") q.caption.rect = { ...q.caption.rect, y: q.caption.rect.y - 1 };
      expect(qrCodes(e), side).toContain("qr_quiet_zone");
    }
  });

  it("refuses a tile that is not white", () => {
    const e = entryFromDisk("C");
    (layerOf(e, "qr") as QrLayer).tile.colour = "#FBF7EE";
    expect(qrCodes(e)).toContain("qr_not_white");
  });

  it("refuses a tile outside the safe inset", () => {
    const e = entryFromDisk("A");
    const q = layerOf(e, "qr") as QrLayer;
    q.tile.rect = { ...q.tile.rect, x: q.tile.rect.x + 30 };
    q.rect = { ...q.rect, x: q.rect.x + 30 };
    q.caption.rect = { ...q.caption.rect, x: q.caption.rect.x + 30 };
    expect(qrCodes(e)).toContain("outside_safe");
  });

  it("refuses a layer drawn over the tile", () => {
    const e = entryFromDisk("D");
    e.front.layers.push({ type: "fill", id: "blot", rect: { x: 530, y: 40, w: 20, h: 20 }, colour: "#000000", bleed: false });
    expect(qrCodes(e)).toContain("qr_covered");
  });
});
