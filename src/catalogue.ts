// loadCatalogue(): the package's data, parsed and checked once. Every rule in validate.ts runs here, and every entry, the
// tokens and the fonts are checked against published.lock.json, so a consumer can never load a catalogue that breaks one.
// Callers get copies.

import { DESIGNS_JSON, FONTS_JSON, LOCK_JSON, RETIRED_JSON, TOKENS_JSON, TOKENS_V2_JSON } from "./generated/data.js";
import { lockProblems, retiredProblems, validateEntry } from "./validate.js";
import type { Catalogue, DesignEntry, Fonts, PublishedLock, Retired, Tokens } from "./types.js";

export class CatalogueError extends Error {
  constructor(public readonly problems: Array<{ code: string; where: string; message: string }>) {
    super(`the postcard design catalogue is not valid:\n${problems.map((p) => `  ${p.code} ${p.where}: ${p.message}`).join("\n")}`);
    this.name = "CatalogueError";
  }
}

let loaded: Catalogue | null = null;

function load(): Catalogue {
  if (loaded) return loaded;
  const tokenList = [JSON.parse(TOKENS_JSON) as Tokens, JSON.parse(TOKENS_V2_JSON) as Tokens];
  const tokenSets: Record<number, Tokens> = {};
  for (const t of tokenList) tokenSets[t.cardTokens] = t;
  const tokens = tokenList[tokenList.length - 1]!;
  const fonts = JSON.parse(FONTS_JSON) as Fonts;
  const designs = (JSON.parse(DESIGNS_JSON) as { designs: DesignEntry[] }).designs;
  const lock = JSON.parse(LOCK_JSON) as PublishedLock;
  const retired = JSON.parse(RETIRED_JSON) as Retired;
  const problems = [
    // Each entry is checked against ITS OWN tokens (its cardTokens), so v1's entries are never held to a strip v1 never had.
    ...designs.flatMap((d) => {
      const own = tokenSets[d.cardTokens];
      if (!own) return [{ code: "card_tokens_unknown", where: `${d.id}@${d.version} cardTokens`, message: `${d.id}@${d.version} is drawn with cardTokens ${d.cardTokens}; this catalogue holds tokens v${Object.keys(tokenSets).join(", v")}` }];
      return validateEntry(d, own, fonts);
    }),
    ...lockProblems(designs, lock, { tokens: tokenList, fonts }),
    ...retiredProblems(retired, designs),
  ];
  if (problems.length > 0) throw new CatalogueError(problems);
  loaded = { tokens, tokenSets, fonts, designs, lock, retired: retired.retired };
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

/** The loaded tokens, fonts and retired list, uncopied, for this package's own functions. `tokens` is the latest file. */
export function internals(): { tokens: Tokens; tokenSets: Record<number, Tokens>; fonts: Fonts; retired: readonly string[] } {
  const c = load();
  return { tokens: c.tokens, tokenSets: c.tokenSets, fonts: c.fonts, retired: c.retired };
}

/** The tokens file for a cardTokens number (a copy), or null when this catalogue holds none. */
export function tokensForVersion(cardTokens: number): Tokens | null {
  const t = load().tokenSets[cardTokens];
  return t ? copy(t) : null;
}
