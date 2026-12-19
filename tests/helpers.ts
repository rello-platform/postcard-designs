import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesignEntry, Fonts, Layer, PublishedLock, Tokens } from "../src/types.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;
}

/** Read fresh from disk every call (so a test can mutate its copy freely). */
export function disk(): { tokens: Tokens; fonts: Fonts; designs: DesignEntry[]; lock: PublishedLock } {
  return {
    tokens: readJson<Tokens>("catalogue/tokens.v1.json"),
    fonts: readJson<Fonts>("catalogue/fonts.v1.json"),
    designs: readJson<{ designs: DesignEntry[] }>("catalogue/designs.json").designs,
    lock: readJson<PublishedLock>("published.lock.json"),
  };
}

export function entryFromDisk(id: string): DesignEntry {
  const e = disk().designs.find((d) => d.id === id && d.version === 1);
  if (!e) throw new Error(`no ${id}@1 on disk`);
  return e;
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
