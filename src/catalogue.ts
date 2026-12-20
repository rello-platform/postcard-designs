// loadCatalogue(): the package's data, parsed and checked once. Every rule in validate.ts runs here, and every entry, the
// tokens and the fonts are checked against published.lock.json, so a consumer can never load a catalogue that breaks one.
// Callers get copies.

import { DESIGNS_JSON, FONTS_JSON, FONTS_V2_JSON, LOCK_JSON, RETIRED_JSON, TOKENS_JSON, TOKENS_V2_JSON, TOKENS_V3_JSON, UPLOAD_ZONES_V1_JSON } from "./generated/data.js";
import { lockProblems, retiredProblems, uploadZonesProblems, validateEntry } from "./validate.js";
import type { Catalogue, DesignEntry, Fonts, PublishedLock, Retired, Tokens, UploadZones } from "./types.js";

export class CatalogueError extends Error {
  constructor(public readonly problems: Array<{ code: string; where: string; message: string }>) {
    super(`the postcard design catalogue is not valid:\n${problems.map((p) => `  ${p.code} ${p.where}: ${p.message}`).join("\n")}`);
    this.name = "CatalogueError";
  }
}

let loaded: Catalogue | null = null;

function load(): Catalogue {
  if (loaded) return loaded;
  const tokenList = [TOKENS_JSON, TOKENS_V2_JSON, TOKENS_V3_JSON].map((t) => JSON.parse(t) as Tokens);
  const tokenSets: Record<number, Tokens> = {};
  for (const t of tokenList) tokenSets[t.cardTokens] = t;
  const tokens = tokenList[tokenList.length - 1]!;
  const fontList = [FONTS_JSON, FONTS_V2_JSON].map((f) => JSON.parse(f) as Fonts);
  const fontSets: Record<number, Fonts> = {};
  for (const f of fontList) fontSets[f.fontsVersion] = f;
  const fonts = fontList[fontList.length - 1]!;
  const designs = (JSON.parse(DESIGNS_JSON) as { designs: DesignEntry[] }).designs;
  const lock = JSON.parse(LOCK_JSON) as PublishedLock;
  const retired = JSON.parse(RETIRED_JSON) as Retired;
  const zoneList = [UPLOAD_ZONES_V1_JSON].map((z) => JSON.parse(z) as UploadZones);
  const uploadZoneSets: Record<number, UploadZones> = {};
  for (const z of zoneList) uploadZoneSets[z.uploadZonesVersion] = z;
  const problems = [
    // Each entry is checked against ITS OWN tokens (its cardTokens), so v1's entries are never held to a strip v1 never had.
    ...designs.flatMap((d) => {
      const own = tokenSets[d.cardTokens];
      if (!own) return [{ code: "card_tokens_unknown", where: `${d.id}@${d.version} cardTokens`, message: `${d.id}@${d.version} is drawn with cardTokens ${d.cardTokens}; this catalogue holds tokens v${Object.keys(tokenSets).join(", v")}` }];
      // ...and with the fonts ITS tokens name (tokens v1/v2 -> fonts v1, v3 -> fonts v2).
      const ownFonts = fontSets[own.fontsVersion];
      if (!ownFonts) return [{ code: "fonts_version", where: `${d.id}@${d.version} cardTokens`, message: `tokens v${own.cardTokens} draw with fonts v${own.fontsVersion}; this catalogue holds fonts v${Object.keys(fontSets).join(", v")}` }];
      return validateEntry(d, own, ownFonts);
    }),
    ...lockProblems(designs, lock, { tokens: tokenList, fonts: fontList, uploadZones: zoneList }),
    ...retiredProblems(retired, designs),
    // Each upload-zones file is checked against the tokens it names and that tokens' fonts (RE-36 U-11).
    ...zoneList.flatMap((z) => {
      const own = tokenSets[z.cardTokens];
      const where = `catalogue/upload-zones.v${z.uploadZonesVersion}.json`;
      if (!own) return [{ code: "card_tokens_unknown", where, message: `upload zones v${z.uploadZonesVersion} name cardTokens ${z.cardTokens}; this catalogue holds tokens v${Object.keys(tokenSets).join(", v")}` }];
      const ownFonts = fontSets[own.fontsVersion];
      if (!ownFonts) return [{ code: "fonts_version", where, message: `tokens v${own.cardTokens} draw with fonts v${own.fontsVersion}; this catalogue holds fonts v${Object.keys(fontSets).join(", v")}` }];
      return uploadZonesProblems(z, own, ownFonts, designs);
    }),
  ];
  if (problems.length > 0) throw new CatalogueError(problems);
  loaded = { tokens, tokenSets, fonts, fontSets, designs, lock, retired: retired.retired, uploadZoneSets };
  return loaded;
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The whole catalogue (a copy). Throws CatalogueError if any rule fails, which the package's own tests prevent. */
export function loadCatalogue(): Catalogue {
  return copy(load());
}

/** One published entry (a copy), or null when this catalogue has no (id, version). */
export function entry(id: string, version: number): DesignEntry | null {
  const e = load().designs.find((d) => d.id === id && d.version === version);
  return e ? copy(e) : null;
}

/** The loaded tokens, fonts and retired list, uncopied, for this package's own functions. `tokens` and `fonts` are the latest files. */
export function internals(): { tokens: Tokens; tokenSets: Record<number, Tokens>; fonts: Fonts; fontSets: Record<number, Fonts>; retired: readonly string[] } {
  const c = load();
  return { tokens: c.tokens, tokenSets: c.tokenSets, fonts: c.fonts, fontSets: c.fontSets, retired: c.retired };
}

/** The fonts file a tokens file draws with (its fontsVersion), uncopied. */
export function fontsForTokens(t: Tokens): Fonts {
  const f = load().fontSets[t.fontsVersion];
  if (!f) throw new Error(`tokens v${t.cardTokens} draw with fonts v${t.fontsVersion}; this catalogue holds fonts v${Object.keys(load().fontSets).join(", v")}`);
  return f;
}

/** The upload-zones file of a version (a copy), the latest when none is named; null when this catalogue holds no such version. */
export function uploadZonesForVersion(version?: number): UploadZones | null {
  const sets = load().uploadZoneSets;
  const v = version ?? Math.max(...Object.keys(sets).map(Number));
  const z = sets[v];
  return z ? copy(z) : null;
}

/** The tokens file for a cardTokens number (a copy), or null when this catalogue holds none. */
export function tokensForVersion(cardTokens: number): Tokens | null {
  const t = load().tokenSets[cardTokens];
  return t ? copy(t) : null;
}
