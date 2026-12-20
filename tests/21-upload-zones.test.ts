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
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { canonicalJson, entry, lockProblems, LEGAL_MAX_CHARS, sha256Hex, uploadZones, uploadZonesProblems } from "../src/index.js";
import { fitTextWith, unitsOf, worstCaseText } from "../src/fit.js";
import type { DesignEntry, Fonts, Rect, TextLayer, Tokens, UploadZones } from "../src/types.js";
import { codes, disk, readJson, ROOT } from "./helpers.js";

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
const problems = (z: unknown, designs?: DesignEntry[]) => uploadZonesProblems(z, v3(), fonts2(), designs ?? disk().designs);

// AUDIT 171 P1 (KA 1564): the file loaded through loadCatalogue() with its lock line re-computed, so the lock cannot be what refuses
// it; the codes it is refused with, or [] when it loads.
// `photoPpi`: the catalogue's photo minimum set on every photo entry drawn with tokens v3, their entry lock lines re-computed too.
const loadedCodes = async (z: unknown, photoPpi?: number): Promise<string[]> => {
  const real = await vi.importActual<Record<string, string>>("../src/generated/data.js");
  const lock = JSON.parse(real.LOCK_JSON!) as { files: Record<string, string>; entries: Record<string, string> };
  lock.files[FILE] = sha256Hex(canonicalJson(z));
  const designs = JSON.parse(real.DESIGNS_JSON!) as { designs: DesignEntry[] };
  if (photoPpi !== undefined) {
    for (const d of designs.designs) {
      if (d.cardTokens !== 3 || d.photoSlot.mode === "none") continue;
      (d.photoSlot as { minEffectivePpi: number }).minEffectivePpi = photoPpi;
      lock.entries[`${d.id}@${d.version}`] = sha256Hex(canonicalJson(d));
    }
  }
  vi.resetModules();
  vi.doMock("../src/generated/data.js", () => ({ ...real, UPLOAD_ZONES_V1_JSON: JSON.stringify(z), LOCK_JSON: JSON.stringify(lock), DESIGNS_JSON: JSON.stringify(designs) }));
  try {
    const fresh = await import("../src/index.js");
    try {
      fresh.loadCatalogue();
      return [];
    } catch (e) {
      if (!(e instanceof fresh.CatalogueError)) throw e;
      return codes((e as { problems: Array<{ code: string }> }).problems);
    }
  } finally {
    vi.doUnmock("../src/generated/data.js");
    vi.resetModules();
  }
};

// Every key path of a JSON value: [path, value] for each object key and array item, depth first.
type Path = Array<string | number>;
const pathsOf = (v: unknown, at: Path = []): Array<[Path, unknown]> => {
  const out: Array<[Path, unknown]> = [];
  if (Array.isArray(v)) v.forEach((x, i) => out.push([[...at, i], x], ...pathsOf(x, [...at, i])));
  else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) out.push([[...at, k], x], ...pathsOf(x, [...at, k]));
  return out;
};
const parentOf = (root: unknown, path: Path) => path.slice(0, -1).reduce<unknown>((o, k) => (o as Record<string | number, unknown>)[k], root) as Record<string | number, unknown>;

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
      ["the postal label emptied", (z) => { (z.labels as Record<string, string>).postal = " "; }, "upload_label"],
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

// AUDIT 171 P1 (KA 1564, HA-4329..4332): the validator is what keeps a later upload-zones version honest, so the file is first held
// to the strict v1 shape (every field present, of its type, every number finite, no extra key), then to the v1 rules as values.
describe("PD-11 fix 1: the strict v1 shape and the pinned v1 values (AUDIT 171 P1)", () => {
  it("the auditor's edits, each with its lock line re-computed, are refused by loadCatalogue() with their own rule's code only", async () => {
    const cases: Array<[string, (z: UploadZones) => void, string]> = [
      ["HA-4329 page.w deleted", (z) => { delete (z.page as Partial<UploadZones["page"]>).w; }, "upload_shape"],
      ["HA-4329 page.h deleted", (z) => { delete (z.page as Partial<UploadZones["page"]>).h; }, "upload_shape"],
      ["HA-4329 page deleted", (z) => { delete (z as Partial<UploadZones>).page; }, "upload_shape"],
      ["HA-4330 a black knock-out", (z) => { z.knockOutColour = "#000000"; }, "upload_colour"],
      ["HA-4331 the front covered as the back", (z) => { z.front.cover = structuredClone(z.back.cover); }, "upload_front"],
      ["HA-4332 a PDF of two pages", (z) => { z.accept.pdfPages = 2; }, "upload_accept"],
      ["HA-4332 100 ppi, its sizes re-computed", (z) => { z.accept.minEffectivePpi = 100; z.accept.minPx = { w: 924, h: 624 }; }, "upload_ppi"],
    ];
    const got: Array<[string, string[]]> = [];
    for (const [name, change] of cases) {
      const z = onDisk();
      change(z);
      got.push([name, await loadedCodes(z)]);
    }
    expect(got.map(([name, c]) => [name, c.length > 0 && c.every((x) => x === cases.find((k) => k[0] === name)![2]) ? "refused by its rule only" : c])).toEqual(
      cases.map(([name]) => [name, "refused by its rule only"]),
    );
    // the control: the shipped file, through the same path, loads
    expect(await loadedCodes(onDisk())).toEqual([]);
  });

  it("the shipped file has the v1 shape, and every key dropped, every extra key, and every value of the wrong type is refused", () => {
    // the files read once: the sweep below runs the rules a few hundred times
    const T = v3(), F = fonts2(), D = disk().designs, shipped = onDisk();
    const onDisk_ = () => structuredClone(shipped);
    const problems = (z: unknown) => uploadZonesProblems(z, T, F, D);
    expect(problems(onDisk_())).toEqual([]);
    const wrong = (v: unknown): unknown[] =>
      typeof v === "number" ? [String(v), NaN, Infinity, -Infinity, null] : typeof v === "string" ? [1, null, [v]] : Array.isArray(v) ? [{}, null, "[]"] : [[], null, "{}"];
    const all = pathsOf(onDisk_());
    expect(all.length).toBeGreaterThan(60);
    const passed: string[] = [];
    for (const [path] of all) {
      // dropped: an object's key (an array item dropped is the cover rule's, below)
      if (typeof path[path.length - 1] === "string") {
        const z = onDisk_() as unknown;
        delete parentOf(z, path)[path[path.length - 1]!];
        if (!codes(problems(z)).includes("upload_shape")) passed.push(`dropped ${path.join(".")}`);
      }
      for (const w of wrong(parentOf(onDisk_(), path)[path[path.length - 1]!])) {
        const z = onDisk_() as unknown;
        parentOf(z, path)[path[path.length - 1]!] = w;
        if (!codes(problems(z)).includes("upload_shape")) passed.push(`${path.join(".")} = ${String(w)}`);
      }
    }
    // an extra key in the file and in every object in it
    const objects: Path[] = [[], ...all.filter(([, v]) => typeof v === "object" && v !== null && !Array.isArray(v)).map(([p]) => p)];
    for (const path of objects) {
      const z = onDisk_() as unknown;
      const o = path.reduce<unknown>((x, k) => (x as Record<string | number, unknown>)[k], z) as Record<string, unknown>;
      o.extra = 1;
      if (!codes(problems(z)).includes("upload_shape")) passed.push(`extra key in ${path.join(".") || "the file"}`);
    }
    expect(passed).toEqual([]);
    // not an object at all
    for (const v of [null, [], "z", 1]) expect(codes(problems(v))).toEqual(["upload_shape"]);
    // the messages name the key: a missing one as missing (not as a wrong type), an extra one as not v1's
    const noW = onDisk_();
    delete (noW.page as Partial<UploadZones["page"]>).w;
    (noW.back.legal.rect as unknown as Record<string, unknown>).extra = 1;
    expect(problems(noW).map((x) => x.message)).toEqual(["page.w is missing", "back.legal.rect.extra is not a key of upload zones v1"]);
  }, 60_000);

  it("a fixed word of the type is the word: units pt, a cover zone a 'zone' knock-out labelled postal, the legal strip 'text' labelled legal, the worst case the agent's", () => {
    const cases: Array<[string, (z: UploadZones) => void]> = [
      ["units in", (z) => { (z as { units: string }).units = "in"; }],
      ["a cover zone's knock-out 'text'", (z) => { (z.back.cover[0] as { knockOut: string }).knockOut = "text"; }],
      ["a cover zone labelled legal", (z) => { (z.back.cover[1] as { label: string }).label = "legal"; }],
      ["the strip's knock-out 'zone'", (z) => { (z.back.legal as { knockOut: string }).knockOut = "zone"; }],
      ["the strip labelled postal", (z) => { (z.back.legal as { label: string }).label = "postal"; }],
      ["the worst case the officer's", (z) => { (z.back.legal.worstCase as { sentence: string }).sentence = "officer"; }],
      ["a count not whole", (z) => { z.back.legal.holdsLines = 10.5; }],
      ["a pixel size not whole", (z) => { z.accept.minPx.w = 1848.5; }],
      ["a kind not a word", (z) => { (z.accept.kinds as unknown[])[1] = 2; }],
    ];
    expect(cases.map(([name, change]) => {
      const z = onDisk();
      change(z);
      return [name, codes(problems(z)).includes("upload_shape")];
    })).toEqual(cases.map(([name]) => [name, true]));
  });

  it("only v1 is held to v1's rules: a file of another uploadZonesVersion is refused, never checked as v1", () => {
    expect([0, 2, 1.5].map((v) => {
      const z = onDisk();
      z.uploadZonesVersion = v;
      return [v, codes(problems(z))];
    })).toEqual([[0, ["upload_version"]], [2, ["upload_version"]], [1.5, ["upload_version"]]]);
  });

  it("the v1 rules are values: the knock-out white, no front cover, one PDF page, the kinds, 20 MB, 1 %, 300 ppi best, the legal words black", () => {
    const cases: Array<[string, (z: UploadZones) => void, string]> = [
      ["a valid non-white hex knock-out", (z) => { z.knockOutColour = "#FFFFFE"; }, "upload_colour"],
      ["one labelled front zone", (z) => { z.front.cover = [structuredClone(z.back.cover[0]!)]; }, "upload_front"],
      ["a PDF of no pages", (z) => { z.accept.pdfPages = 0; }, "upload_accept"],
      ["a kind added", (z) => { (z.accept.kinds as string[]).push("gif"); }, "upload_accept"],
      ["a kind dropped", (z) => { z.accept.kinds.pop(); }, "upload_accept"],
      ["the kinds reordered", (z) => { z.accept.kinds.reverse(); }, "upload_accept"],
      ["21 MB", (z) => { z.accept.maxBytes = 21 * 1024 * 1024; }, "upload_accept"],
      ["5 % aspect", (z) => { z.accept.aspectTolerance = 0.05; }, "upload_accept"],
      ["400 ppi best, its sizes re-computed", (z) => { z.accept.bestPpi = 400; z.accept.bestPx = { w: 3696, h: 2496 }; }, "upload_accept"],
      ["the legal words grey", (z) => { z.back.legal.colour = "#777777"; }, "upload_legal_colour"],
      ["the legal words white", (z) => { z.back.legal.colour = "#FFFFFF"; }, "upload_legal_colour"],
    ];
    expect(cases.map(([name, change]) => {
      const z = onDisk();
      change(z);
      return [name, codes(problems(z))];
    })).toEqual(cases.map(([name, , code]) => [name, [code]]));
  });

  it("the minimum ppi is the catalogue's one photoSlot.minEffectivePpi (the entries drawn with the zones' tokens), the sizes cross-checked to it", () => {
    const { designs } = disk();
    const own = designs.filter((d) => d.cardTokens === 3 && d.photoSlot.mode !== "none");
    expect(own.length).toBeGreaterThan(0);
    expect([...new Set(own.map((d) => (d.photoSlot as { minEffectivePpi: number }).minEffectivePpi))]).toEqual([200]);
    expect(problems(onDisk(), designs)).toEqual([]);
    // the catalogue at 250: the file's 200 is refused, and 250 with its sizes is the only minimum that passes
    const at = (ppi: number, which: (d: DesignEntry) => boolean = () => true) =>
      structuredClone(designs).map((d) => (d.cardTokens === 3 && d.photoSlot.mode !== "none" && which(d) ? { ...d, photoSlot: { ...d.photoSlot, minEffectivePpi: ppi } } : d));
    expect(codes(problems(onDisk(), at(250)))).toEqual(["upload_ppi"]);
    const z = onDisk();
    z.accept.minEffectivePpi = 250;
    z.accept.minPx = { w: 2310, h: 1560 };
    expect(problems(z, at(250))).toEqual([]);
    // 250 with 200's sizes: the cross-check refuses it
    const y = onDisk();
    y.accept.minEffectivePpi = 250;
    expect(codes(problems(y, at(250)))).toEqual(["upload_pixels"]);
    // entries of other tokens do not count; entries of the zones' tokens that disagree leave no one number
    expect(problems(onDisk(), designs.map((d) => (d.cardTokens === 1 && d.photoSlot.mode !== "none" ? { ...d, photoSlot: { ...d.photoSlot, minEffectivePpi: 150 } } : d)))).toEqual([]);
    // (the message says why: there is no one number, not that the file's differs from it)
    expect(problems(onDisk(), at(150, (d) => d.id === "F")).map((x) => [x.code, x.message])).toEqual([
      ["upload_ppi", "the entries drawn with tokens v3 hold no one photoSlot.minEffectivePpi (200, 150): the upload minimum has nothing to be"],
    ]);
    // no photo entry at the zones' tokens: no number to pin the file to
    expect(problems(onDisk(), designs.filter((d) => d.cardTokens !== 3)).map((x) => [x.code, x.message])).toEqual([
      ["upload_ppi", "the entries drawn with tokens v3 hold no one photoSlot.minEffectivePpi (none): the upload minimum has nothing to be"],
    ]);
  });

  it("the file names the test that checks its cover zones (tests/21-upload-zones.test.ts), and that test exists", () => {
    const named = /tests\/[0-9]+-upload-zones\.test\.ts/.exec(onDisk().back.coverSource)?.[0];
    expect(named).toBe("tests/21-upload-zones.test.ts");
    expect(existsSync(join(ROOT, named!))).toBe(true);
  });
});

// AUDIT 171 P2 (KA 1588, HA-4347): fix 1 pinned bestPpi (300) and minEffectivePpi (the catalogue's) and lost the order between
// them, so a catalogue whose minimum is 400 loaded a file whose "best" is below its minimum. The order is its own rule again.
describe("PD-11 fix 2: the best ppi is never below the minimum, whatever the catalogue's minimum (AUDIT 171 P2 HA-4347)", () => {
  const atPpi = (min: number, best: number): UploadZones => {
    const z = onDisk();
    z.accept.minEffectivePpi = min;
    z.accept.minPx = { w: Math.round(9.24 * min), h: Math.round(6.24 * min) };
    z.accept.bestPpi = best;
    z.accept.bestPx = { w: Math.round(9.24 * best), h: Math.round(6.24 * best) };
    return z;
  };

  it("the auditor's control: the catalogue at 400, the file at 400 best 300, sizes cross-checked, lock lines re-computed: refused by the order rule only", async () => {
    const got = await loadedCodes(atPpi(400, 300), 400);
    expect(got).toEqual(["upload_ppi"]);
    expect(problems(atPpi(400, 300), disk().designs.map((d) => (d.cardTokens === 3 && d.photoSlot.mode !== "none" ? { ...d, photoSlot: { ...d.photoSlot, minEffectivePpi: 400 } } : d))).map((x) => x.message))
      .toEqual(["accept.bestPpi 300 is below accept.minEffectivePpi 400: the best is never below the minimum"]);
  });

  it("the passing controls: the catalogue at 300 with the file at 300 best 300, and the shipped 200 best 300, load", async () => {
    expect(await loadedCodes(atPpi(300, 300), 300)).toEqual([]);
    expect(await loadedCodes(onDisk())).toEqual([]);
    expect(onDisk().accept).toMatchObject({ minEffectivePpi: 200, bestPpi: 300 });
  });
});

