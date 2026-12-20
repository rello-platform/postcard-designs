import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesignEntry, Fonts, Layer, PublishedLock, Tokens } from "../src/types.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;
}

/**
 * Read fresh from disk every call (so a test can mutate its copy freely). `tokens` and `fonts` are v1's (what A@1-D@1 are
 * drawn with, and what the older tests were written against); `tokenSets` and `fontSets` hold every file.
 */
export function disk(): { tokens: Tokens; tokenSets: Record<number, Tokens>; fonts: Fonts; fontSets: Record<number, Fonts>; designs: DesignEntry[]; lock: PublishedLock } {
  const tokenSets: Record<number, Tokens> = {
    1: readJson<Tokens>("catalogue/tokens.v1.json"),
    2: readJson<Tokens>("catalogue/tokens.v2.json"),
    3: readJson<Tokens>("catalogue/tokens.v3.json"),
  };
  const fontSets: Record<number, Fonts> = { 1: readJson<Fonts>("catalogue/fonts.v1.json"), 2: readJson<Fonts>("catalogue/fonts.v2.json") };
  return {
    tokens: tokenSets[1]!,
    tokenSets,
    fonts: fontSets[1]!,
    fontSets,
    designs: readJson<{ designs: DesignEntry[] }>("catalogue/designs.json").designs,
    lock: readJson<PublishedLock>("published.lock.json"),
  };
}

export function entryFromDisk(id: string, version = 1): DesignEntry {
  const e = disk().designs.find((d) => d.id === id && d.version === version);
  if (!e) throw new Error(`no ${id}@${version} on disk`);
  return e;
}

/** The tokens file an entry is drawn with (its own cardTokens), read from disk. */
export function tokensOf(e: DesignEntry): Tokens {
  const t = disk().tokenSets[e.cardTokens];
  if (!t) throw new Error(`no tokens v${e.cardTokens} on disk for ${e.id}@${e.version}`);
  return t;
}

/** The fonts file an entry is drawn with (its tokens' fontsVersion), read from disk. */
export function fontsOf(e: DesignEntry): Fonts {
  const f = disk().fontSets[tokensOf(e).fontsVersion];
  if (!f) throw new Error(`no fonts v${tokensOf(e).fontsVersion} on disk for ${e.id}@${e.version}`);
  return f;
}

/** The entries of entry schema 1 (tokens v1/v2: A-D), which the older "read directly" tests describe; schema 2 has tests/15. */
export const schema1 = (designs: DesignEntry[]) => designs.filter((d) => (disk().tokenSets[d.cardTokens]?.entrySchema ?? 1) === 1);

export function layerOf(e: DesignEntry, id: string): Layer {
  for (const side of [e.front, e.back]) {
    const l = side.layers.find((x) => x.id === id);
    if (l) return l;
  }
  throw new Error(`no layer ${id} in ${e.id}@${e.version}`);
}

export function codes(problems: Array<{ code: string }>): string[] {
  return problems.map((p) => p.code);
}
