// Spec test (5): every QR rect >= 0.9 in square, inside the safe inset, with room for 4 quiet modules, on white.
import { describe, expect, it } from "vitest";
import { entrySha256, lockProblems, validateEntry } from "../src/index.js";
import type { DesignEntry, QrLayer, Rect, UploadZones } from "../src/types.js";
import { codes, disk, entryFromDisk, layerOf, readJson, schema1 } from "./helpers.js";

const { tokens, fonts } = disk();
const qrCodes = (e: unknown) => validateEntry(e, tokens, fonts).map((p) => p.code).filter((c) => c.startsWith("qr_") || c === "outside_safe");

describe("(5) the QR code", () => {
  it("in every published entry: square, >= 0.9 in, quiet zone of 4 of the largest modules, white tile, inside the safe inset (read directly)", () => {
    const g = tokens.geometry;
    for (const e of schema1(disk().designs)) { // schema 1 (A-D: a caption on every tile); schema 2 in tests/15
      const q = layerOf(e, "qr") as QrLayer;
      const r = q.rect, t = q.tile.rect;
      expect(r.w, e.id).toBe(r.h);
      expect(r.w, e.id).toBeGreaterThanOrEqual(0.9 * 72);
      // The largest module is the code's side over the fewest modules a QR code has (version 1 = 21).
      const qz = (4 * r.w) / 21;
      expect(r.x - t.x, e.id).toBeGreaterThanOrEqual(qz);
      expect(r.y - t.y, e.id).toBeGreaterThanOrEqual(qz);
      expect(t.x + t.w - (r.x + r.w), e.id).toBeGreaterThanOrEqual(qz);
      expect(q.caption!.rect.y, e.id).toBeGreaterThanOrEqual(r.y + r.h + qz);
      expect(q.tile.colour, e.id).toBe("#FFFFFF");
      expect(t.x, e.id).toBeGreaterThanOrEqual(g.safeInset);
      expect(t.y, e.id).toBeGreaterThanOrEqual(g.safeInset);
      expect(t.x + t.w, e.id).toBeLessThanOrEqual(g.trimW - g.safeInset);
      expect(t.y + t.h, e.id).toBeLessThanOrEqual(g.trimH - g.safeInset);
    }
  });

  // HA-3757: the quiet square (the code grown by 4 modules at the 21-module worst case) and the caption lie inside the
  // tile's ROUNDED white shape, corner arcs included. Written here from the geometry, not from the validator: a point is
  // inside a rounded rect when its distance to the rect of the corner-arc centres is at most the radius.
  const inRounded = (t: Rect, rad: number, x: number, y: number) => {
    const cx = Math.min(Math.max(x, t.x + rad), t.x + t.w - rad), cy = Math.min(Math.max(y, t.y + rad), t.y + t.h - rad);
    return x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h && (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad + 1e-9;
  };
  const cornersOf = (r: Rect): Array<[number, number]> => [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]];
  const qrProblems = (e: unknown) => validateEntry(e, tokens, fonts).filter((p) => p.code === "qr_quiet_zone" || p.code === "schema");

  it("HA-3757 in every published entry: the quiet square and the caption are inside the rounded tile (read directly)", () => {
    for (const e of schema1(disk().designs)) { // schema 1 (A-D: a caption on every tile); schema 2 in tests/15
      const q = layerOf(e, "qr") as QrLayer;
      const r = q.rect, t = q.tile.rect, rad = q.tile.radius;
      const qz = (4 * r.w) / 21;
      expect(rad, e.id).toBeLessThanOrEqual(Math.min(t.w, t.h) / 2);
      const quiet = { x: r.x - qz, y: r.y - qz, w: r.w + 2 * qz, h: r.h + 2 * qz };
      for (const [x, y] of cornersOf(quiet)) expect(inRounded(t, rad, x, y), `${e.id} quiet corner (${x.toFixed(3)}, ${y.toFixed(3)})`).toBe(true);
      for (const [x, y] of cornersOf(q.caption!.rect)) expect(inRounded(t, rad, x, y), `${e.id} caption corner (${x}, ${y})`).toBe(true);
    }
  });

  it("HA-3757 the auditor's fixture: A@3 = A@1 with only version and tile radius (50) changed, its lock line supplied, is refused", () => {
    const { designs, lock } = disk();
    const a2 = { ...entryFromDisk("A"), version: 3 } as DesignEntry;
    const q = layerOf(a2, "qr") as QrLayer;
    q.tile.radius = 50;
    expect(50).toBeLessThanOrEqual(Math.min(q.tile.rect.w, q.tile.rect.h) / 2); // a legal radius for this tile
    // The lock cannot catch it (the new line is supplied, as the auditor did); only the rule can.
    const lock2 = { ...lock, entries: { ...lock.entries, "A@3": entrySha256(a2) } };
    expect(lockProblems([...designs, a2], lock2, { tokens: [tokens, disk().tokenSets[2]!, disk().tokenSets[3]!], fonts: [fonts, disk().fontSets[2]!], uploadZones: readJson<UploadZones>("catalogue/upload-zones.v1.json") })).toEqual([]);
    // Refused by the quiet-square rule itself (the caption rule refuses it too; that alone would not prove the fix).
    expect(qrProblems(a2).map((p) => p.message).join(" ")).toMatch(/quiet zone \(4 modules/);
  });

  it("HA-3757 the old v1 tile (100 x 112, 14 pt margins, radius 9) is refused; the same tile with square corners passes", () => {
    for (const rad of [9, 0]) {
      const e = entryFromDisk("A");
      const q = layerOf(e, "qr") as QrLayer;
      const r = q.rect;
      q.tile = { ...q.tile, radius: rad, rect: { x: r.x - 14, y: r.y - 14, w: 100, h: 112 } };
      q.caption!.rect = { x: r.x - 14, y: r.y + r.w + 14, w: 100, h: 12 };
      if (rad === 9) expect(qrProblems(e).map((p) => p.message).join(" "), "radius 9").toMatch(/quiet zone \(4 modules/);
      else expect(qrProblems(e), "radius 0").toEqual([]);
    }
  });

  it("HA-3757 boundary: a margin that puts the quiet square's corner exactly on the arc passes; 0.01 pt less is refused", () => {
    for (const [less, want] of [[0, "pass"], [0.01, "fail"]] as const) {
      const e = entryFromDisk("A");
      const q = layerOf(e, "qr") as QrLayer;
      const r = q.rect, rad = q.tile.radius, bottom = q.tile.rect.y + q.tile.rect.h;
      expect(rad, "the boundary needs a rounded tile").toBeGreaterThan(0);
      // The quiet corner is on the arc when the margin beyond the quiet zone is rad * (1 - 1/sqrt 2).
      const m = (4 * r.w) / 21 + rad * (1 - Math.SQRT1_2) - less;
      q.tile.rect = { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: bottom - (r.y - m) };
      q.caption!.rect = { ...q.caption!.rect, x: q.tile.rect.x + rad, w: q.tile.rect.w - 2 * rad };
      if (want === "pass") expect(qrProblems(e)).toEqual([]);
      else expect(qrProblems(e).map((p) => p.message).join(" ")).toMatch(/quiet zone \(4 modules/);
    }
  });

  it("HA-3757 a caption that reaches into a rounded corner is refused", () => {
    const e = entryFromDisk("D");
    const q = layerOf(e, "qr") as QrLayer;
    q.caption!.rect = { ...q.caption!.rect, x: q.tile.rect.x, w: q.tile.rect.w };
    expect(q.tile.radius).toBeGreaterThan(0);
    expect(codes(qrProblems(e))).toContain("qr_quiet_zone");
  });

  it("HA-3757 a tile radius over half the tile's short side is refused (the shape is undefined)", () => {
    const e = entryFromDisk("B");
    const q = layerOf(e, "qr") as QrLayer;
    q.tile.radius = Math.min(q.tile.rect.w, q.tile.rect.h) / 2 + 0.5;
    expect(qrProblems(e).map((p) => p.message).join(" ")).toMatch(/radius/);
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

  it("refuses a quiet zone thinner than 4 modules on any side (straight edges: square corners, each side 0.01 pt short)", () => {
    for (const side of ["left", "top", "right", "bottom"] as const) {
      const e = entryFromDisk("D");
      const q = layerOf(e, "qr") as QrLayer;
      q.tile.radius = 0;
      expect(qrCodes(e), `${side} control`).toEqual([]);
      const r = q.rect, t = q.tile.rect, qz = (4 * r.w) / 21;
      const cut = (margin: number) => margin - qz + 0.01;
      if (side === "left") { const c = cut(r.x - t.x); q.tile.rect = { ...t, x: t.x + c, w: t.w - c }; }
      if (side === "top") { const c = cut(r.y - t.y); q.tile.rect = { ...t, y: t.y + c, h: t.h - c }; }
      if (side === "right") q.tile.rect = { ...t, w: t.w - cut(t.x + t.w - (r.x + r.w)) };
      if (side === "bottom") q.caption!.rect = { ...q.caption!.rect, y: q.caption!.rect.y - cut(q.caption!.rect.y - (r.y + r.h)) };
      if (side !== "bottom") q.caption!.rect = { ...q.caption!.rect, x: Math.max(q.caption!.rect.x, q.tile.rect.x), w: Math.min(q.caption!.rect.x + q.caption!.rect.w, q.tile.rect.x + q.tile.rect.w) - Math.max(q.caption!.rect.x, q.tile.rect.x) };
      expect(qrCodes(e), side).toContain("qr_quiet_zone");
      const msgs = validateEntry(e, tokens, fonts).map((p) => p.message).join(" ");
      expect(msgs, side).toMatch(side === "bottom" ? /caption starts/ : /quiet zone \(4 modules/);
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
    q.caption!.rect = { ...q.caption!.rect, x: q.caption!.rect.x + 30 };
    expect(qrCodes(e)).toContain("outside_safe");
  });

  it("refuses a layer drawn over the tile", () => {
    const e = entryFromDisk("D");
    e.front.layers.push({ type: "fill", id: "blot", rect: { x: 530, y: 40, w: 20, h: 20 }, colour: "#000000", bleed: false });
    expect(qrCodes(e)).toContain("qr_covered");
  });
});
