// loadCatalogue(): the package's data, parsed and checked once. Every rule in validate.ts runs here, and every entry, the
// tokens and the fonts are checked against published.lock.json, so a consumer can never load a catalogue that breaks one.
// Callers get copies.

import { DESIGNS_JSON, FONTS_JSON, LOCK_JSON, TOKENS_JSON } from "./generated/data.js";
import { lockProblems, validateEntry } from "./validate.js";
import type { Catalogue, DesignEntry, Fonts, PublishedLock, Tokens } from "./types.js";

export class CatalogueError extends Error {
  constructor(public readonly problems: Array<{ code: string; where: string; message: string }>) {
    super(`the postcard design catalogue is not valid:\n${problems.map((p) => `  ${p.code} ${p.where}: ${p.message}`).join("\n")}`);
    this.name = "CatalogueError";
  }
}

let loaded: Catalogue | null = null;

function load(): Catalogue {
  if (loaded) return loaded;
  const tokens = JSON.parse(TOKENS_JSON) as Tokens;
  const fonts = JSON.parse(FONTS_JSON) as Fonts;
  const designs = (JSON.parse(DESIGNS_JSON) as { designs: DesignEntry[] }).designs;
  const lock = JSON.parse(LOCK_JSON) as PublishedLock;
  const problems = [...designs.flatMap((d) => validateEntry(d, tokens, fonts)), ...lockProblems(designs, lock, { tokens, fonts })];
  if (problems.length > 0) throw new CatalogueError(problems);
  loaded = { tokens, fonts, designs, lock };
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

/** The loaded tokens and fonts, uncopied, for this package's own functions. */
export function internals(): { tokens: Tokens; fonts: Fonts } {
  const c = load();
  return { tokens: c.tokens, fonts: c.fonts };
}
