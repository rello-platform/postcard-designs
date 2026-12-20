// RE-36 U-11 PD-11 ("Your own design", KA 1547/1564): catalogue/upload-zones.v1.json, the zones printed over an agent's own
// uploaded card. Rello's upload screen draws them over the agent's file and Report-Engine (RE-11b) prints them:
//   - the message side's postal zones (Stannp's address and indicia box, the USPS barcode strip), copied rect for rect from the
//     tokens file the zones name, painted white, labelled "Covered by postal rules";
//   - the strip the sender's legal line prints in (OD-6: A@2's legal rect), below the ZIP line, clear of both postal zones,
//     labelled "Legal line", only the drawn lines' panel painted white;
//   - what a file must be (OD-1/2/3): a PDF of one page, a PNG or a JPEG, 9.24 x 6.24 in, 200 ppi or more, 20 MB at most.
// The file is published as tokens and fonts are: its own line in published.lock.json, never changed, a new version a new file.
//
// The legal strip holds the MEASURED worst case. The sentence an uploaded back prints is the agent's (Report-Engine
// agent_legal_line, app/templates/farm_mailers.py:876; postcard_design._legal_text:1042-1050): Rello's mailed-card sender is always
// an agent (src/lib/mail/provider.ts MailCardSender kind "agent" @ Rello bf6422d47) and an agent sender cannot be co-branded
// (farm_mailers.py:391-394), so the loan officer's co-brand sentence (12 lines) never prints on one. Its worst case, from
// Report-Engine's own fit at the strip (tests/fixtures/pd11/worst-agent-legal.json), takes 8 lines at 6 pt; the strip holds 10.
import { describe, expect, it, vi } from "vitest";
import { canonicalJson, entry, lockProblems, LEGAL_MAX_CHARS, sha256Hex, uploadZones, uploadZonesProblems } from "../src/index.js";
import { fitTextWith, unitsOf, worstCaseText } from "../src/fit.js";
import type { Fonts, Rect, TextLayer, Tokens, UploadZones } from "../src/types.js";
import { codes, disk, readJson } from "./helpers.js";

const FILE = "catalogue/upload-zones.v1.json";
const onDisk = () => readJson<UploadZones>(FILE);
const v3 = (): Tokens => disk().tokenSets[3]!;
const fonts2 = (): Fonts => disk().fontSets[2]!;
const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inner = (z: UploadZones): Rect => {
  const { rect: r, inset: i } = z.back.legal;
  return { x: r.x + i, y: r.y + i, w: r.w - 2 * i, h: r.h - 2 * i };
};
const filesOf = (zones?: UploadZones) => {
  const { tokenSets, fontSets } = disk();
  return { tokens: [tokenSets[1]!, tokenSets[2]!, tokenSets[3]!], fonts: [fontSets[1]!, fontSets[2]!], uploadZones: zones ?? onDisk() };
};
const problems = (z: UploadZones) => uploadZonesProblems(z, v3(), fonts2());

type WorstAgent = {
  provenance: Record<string, string>;
  strip: { rect: Rect; lineHeight: number; face: string };
  text: string;
  re: { pt: number; lines: string[]; credentials: number; licenceKept: boolean };
  bound: { breakCostPt: number; widestPrintedPt: number };
};
const WORST = readJson<WorstAgent>("tests/fixtures/pd11/worst-agent-legal.json");

describe("PD-11: catalogue/upload-zones.v1.json", () => {
  it("uploadZones() is the file, a copy each call; the latest when no version is named; null for a version it does not hold", () => {
    const z = uploadZones()!;
    expect(z).toEqual(onDisk());
    expect(uploadZones(1)).toEqual(z);
    expect(uploadZones(2)).toBeNull();
    z.back.legal.rect.y = 0;
    expect(uploadZones()!.back.legal.rect.y).toBe(328);
    expect(z.uploadZonesVersion).toBe(1);
    expect(z.cardTokens).toBe(3);
  });

  it("has its own line in published.lock.json, the sha256 of its canonical JSON; a changed file or a dropped line is refused", () => {
    const { designs, lock } = disk();
    expect(lock.files[FILE]).toBe(sha256Hex(canonicalJson(onDisk())));
    expect(lockProblems(designs, lock, filesOf())).toEqual([]);
    const moved = onDisk();
    moved.back.legal.rect.x = 25;
    const p = lockProblems(designs, lock, filesOf(moved));
    expect([codes(p), p[0]!.where]).toEqual([["lock_file_mismatch"], FILE]);
    const noLine = { ...lock, files: { ...lock.files } };
    delete noLine.files[FILE];
    expect(codes(lockProblems(designs, noLine, filesOf()))).toEqual(["lock_file_unpublished"]);
    // a lock that names the file and a call that leaves it out: the published file is missing
    const { tokenSets, fontSets } = disk();
    expect(codes(lockProblems(designs, lock, { tokens: [tokenSets[1]!, tokenSets[2]!, tokenSets[3]!], fonts: [fontSets[1]!, fontSets[2]!] }))).toEqual(["lock_file_missing"]);
  });

  it("the page is the trim plus the bleed: 665.28 x 449.28 pt, 9.24 x 6.24 in; 200 ppi is 1848 x 1248 px, 300 ppi 2772 x 1872", () => {
    const z = onDisk();
    expect(z.page).toEqual({ w: 665.28, h: 449.28 });
    expect(z.geometry).toEqual({ trimW: 648, trimH: 432, bleed: 8.64, safeInset: 9 });
    expect(z.accept).toMatchObject({ kinds: ["pdf", "png", "jpeg"], maxBytes: 20 * 1024 * 1024, pdfPages: 1, sizeIn: { w: 9.24, h: 6.24 },
      aspectTolerance: 0.01, minEffectivePpi: 200, bestPpi: 300, minPx: { w: 1848, h: 1248 }, bestPx: { w: 2772, h: 1872 } });
    // the minimum is the catalogue's own photo rule, not a second number
    expect(z.accept.minEffectivePpi).toBe((entry("A", 2)!.photoSlot as { minEffectivePpi: number }).minEffectivePpi);
    expect(problems(z)).toEqual([]);
  });

  it("the message side's cover zones are tokens v3's noArtZones.back, rect for rect, each labelled 'Covered by postal rules'", () => {
    const z = onDisk();
    expect(z.back.cover.map((c) => [c.name, c.rect])).toEqual(v3().noArtZones.back.map((n) => [n.name, n.rect]));
    expect(z.back.cover.map((c) => [c.label, c.knockOut])).toEqual([["postal", "zone"], ["postal", "zone"]]);
    expect(z.labels).toEqual({ postal: "Covered by postal rules", legal: "Legal line" });
    expect(z.front.cover).toEqual([]);
    expect(z.knockOutColour).toBe("#FFFFFF");
  });

  it("the legal strip is A@2's legal rect (OD-6), inside the safe area, below the ZIP line and clear of both postal zones", () => {
    const z = onDisk(), r = z.back.legal.rect;
    const a2 = entry("A", 2)!.back.layers.find((l) => l.id === "legal") as TextLayer;
    expect(r).toEqual(a2.rect);
    expect(r).toEqual({ x: 24, y: 328, w: 253, h: 86 });
    expect(r.y).toBeGreaterThanOrEqual(v3().zipRule!.belowY);
    for (const n of v3().noArtZones.back) expect([n.name, hit(r, n.rect)]).toEqual([n.name, false]);
    const s = z.geometry.safeInset;
    expect(r.x >= s && r.y >= s && r.x + r.w <= 648 - s && r.y + r.h <= 432 - s).toBe(true);
    expect(z.back.legal).toMatchObject({ font: "text", minPt: 6, maxPt: 7, lineHeight: 1.3, inset: 3, holdsLines: 10, knockOut: "text", label: "legal" });
  });

  it("holds the legal words' own limit: LEGAL_MAX_CHARS' worst case fits the inset strip at 6 pt or more in its 10 lines", () => {
    const z = onDisk(), L = z.back.legal;
    const f = fitTextWith({ rect: inner(z), font: L.font, maxPt: L.maxPt, minPt: L.minPt, lineHeight: L.lineHeight, maxLines: L.holdsLines }, worstCaseText(LEGAL_MAX_CHARS), fonts2());
    expect([f.fits, f.pt! >= 6, f.lines.length <= L.holdsLines]).toEqual([true, true, true]);
  });

  it("holds the agent's worst legal sentence: Report-Engine's fit at the strip prints it complete at 6 pt in 8 of the 10 lines, and the bound from the metrics is 8", () => {
    const z = onDisk(), L = z.back.legal, face = fonts2().fonts[L.font]!;
    expect(WORST.strip).toEqual({ rect: inner(z), lineHeight: L.lineHeight, face: face.reportEngineName });
    for (const k of ["command", "measure", "reCommit", "reFunctions", "requests"]) expect([k, (WORST.provenance[k] ?? "").length > 10]).toEqual([k, true]);
    expect(WORST.provenance.reCommit).toMatch(/^[0-9a-f]{40}$/);
    // Report-Engine drew it: the complete sentence (the licence kept), cut at line breaks, 6 pt, 8 lines
    expect(WORST.re).toMatchObject({ pt: 6, credentials: 1, licenceKept: true });
    expect(WORST.re.lines.length).toBe(8);
    expect(WORST.re.lines.join("").replace(/ /g, "")).toBe(WORST.text.replace(/ /g, ""));
    expect(WORST.re.lines.length).toBeLessThanOrEqual(L.holdsLines);
    // each drawn line fits the strip's width at 6 pt by the catalogue's own advances
    for (const ln of WORST.re.lines) expect((unitsOf(face.advances, ln)! * 6) / face.unitsPerEm).toBeLessThanOrEqual(inner(z).w + 1e-9);
    // the bound from the metrics (Report-Engine fix 7's legal_lines_bound): (L - 1)(w - n_max) < T + credentials x break cost
    const widest = (Math.max(...Object.values(face.advances as Record<string, number>)) * 6) / face.unitsPerEm;
    expect(Number(widest.toFixed(3))).toBe(WORST.bound.widestPrintedPt);
    const T = (unitsOf(face.advances, WORST.text)! * 6) / face.unitsPerEm;
    const bound = Math.ceil((T + WORST.re.credentials * WORST.bound.breakCostPt) / (inner(z).w - widest) - 1e-9);
    expect([bound, bound <= L.holdsLines, L.holdsLines]).toEqual([8, true, 10]);
    expect(z.back.legal.worstCase).toMatchObject({ sentence: "agent", lines: 8 });
  });

  it("the rules refuse a strip in the barcode strip, above the ZIP line, outside the safe area, too small for its worst case, or with no label", () => {
    const cases: Array<[string, (z: UploadZones) => void, string]> = [
      ["moved into the USPS strip", (z) => { z.back.legal.rect = { x: 320, y: 390, w: 253, h: 30 }; }, "upload_legal_cover"],
      ["moved into Stannp's box", (z) => { z.back.legal.rect.x = 120; }, "upload_legal_cover"],
      ["above the ZIP line", (z) => { z.back.legal.rect.y = 200; }, "upload_legal_zip"],
      ["outside the safe area", (z) => { z.back.legal.rect.x = 4; }, "upload_legal_safe"],
      ["a 50 pt strip holds 6 lines, fewer than the 8 measured", (z) => { z.back.legal.rect.h = 50; z.back.legal.holdsLines = 5; }, "upload_legal_worst"],
      ["holdsLines not the strip's", (z) => { z.back.legal.holdsLines = 11; }, "upload_legal_lines"],
      ["the legal label dropped", (z) => { (z.labels as Record<string, string>).legal = ""; }, "upload_label"],
      ["the postal label dropped", (z) => { delete (z.labels as Partial<Record<string, string>>).postal; }, "upload_label"],
      ["a cover zone dropped", (z) => { z.back.cover.pop(); }, "upload_cover"],
      ["a cover zone moved", (z) => { z.back.cover[1]!.rect.y = 380; }, "upload_cover"],
      ["the page not the bleed width", (z) => { z.page.w = 648; }, "upload_page"],
      ["the page not the bleed height", (z) => { z.page.h = 432; }, "upload_page"],
      ["the pixels not the size at the ppi", (z) => { z.accept.minPx.w = 1800; }, "upload_pixels"],
      ["the knock-out not a colour", (z) => { z.knockOutColour = "white"; }, "upload_colour"],
    ];
    for (const [name, change, code] of cases) {
      const z = onDisk();
      change(z);
      expect([name, codes(problems(z)).includes(code)]).toEqual([name, true]);
    }
    // the 575-character limit is checked too: an inset strip of 63 pt holds 8 lines, the agent's 8 fit and the limit's worst case needs 10
    const z = onDisk();
    z.back.legal.rect.h = 69;
    z.back.legal.holdsLines = 8;
    expect(codes(problems(z))).toEqual(["upload_legal_words"]);
  });

  it("loadCatalogue() runs the rules on the file it ships: a strip moved into the USPS strip (its lock line supplied) is refused", async () => {
    const real = await vi.importActual<Record<string, string>>("../src/generated/data.js");
    const z = JSON.parse(real.UPLOAD_ZONES_V1_JSON!) as UploadZones;
    z.back.legal.rect = { x: 320, y: 390, w: 253, h: 30 };
    const lock = JSON.parse(real.LOCK_JSON!) as { files: Record<string, string> };
    lock.files[FILE] = sha256Hex(canonicalJson(z));
    vi.resetModules();
    vi.doMock("../src/generated/data.js", () => ({ ...real, UPLOAD_ZONES_V1_JSON: JSON.stringify(z), LOCK_JSON: JSON.stringify(lock) }));
    try {
      const fresh = await import("../src/index.js");
      let thrown: unknown = null;
      try { fresh.loadCatalogue(); } catch (e) { thrown = e; }
      expect(thrown).toBeInstanceOf(fresh.CatalogueError);
      const got = (thrown as { problems: Array<{ code: string; message: string }> }).problems;
      expect(got.filter((p) => p.code === "upload_legal_cover").map((p) => p.message)).toEqual(["the legal strip touches stannpAddressAndIndicia", "the legal strip touches uspsBarcodeClearStrip"]);
    } finally {
      vi.doUnmock("../src/generated/data.js");
      vi.resetModules();
    }
    // the shipped file loads
    const again = await import("../src/index.js");
    expect(again.uploadZones()!.back.legal.rect.y).toBe(328);
  });
});
