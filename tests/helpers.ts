import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesignEntry, Fonts, Layer, PublishedLock, Tokens } from "../src/types.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;
}

/** Read fresh from disk every call (so a test can mutate its copy freely). */
export function disk(): { tokens: Tokens; tokenSets: Record<number, Tokens>; fonts: Fonts; designs: DesignEntry[]; lock: PublishedLock } {
  const tokenSets: Record<number, Tokens> = { 1: readJson<Tokens>("catalogue/tokens.v1.json"), 2: readJson<Tokens>("catalogue/tokens.v2.json") };
  return {
    tokens: tokenSets[1]!,
    tokenSets,
    fonts: readJson<Fonts>("catalogue/fonts.v1.json"),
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
