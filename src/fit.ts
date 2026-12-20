// Fitting words into a text slot (vectors/fit.json says the rule in full; its expectations come from an independent
// Python reference). Width is the sum of the font's advance widths, no kerning: Report-Engine draws with ReportLab, which
// does not kern, so the preview, this check and the print agree. Comparisons are made in font units times points, where
// every quantity is an integer or a multiple of 0.5, so they are exact in binary floating point in any language.
//
// fitText never throws on words (HA-3758 rule 1): a code point the font has no glyph for makes the words unfit, with the
// reason "cannot_print". Words that fit at no size are unfit with the reason "does_not_fit".

import type { DataLayer, Fonts, LabelLayer, SenderLayer, TextLayer, TextSetting, Tokens } from "./types.js";

export interface Fit {
  fits: boolean;
  /** The largest size that fits, or null. */
  pt: number | null;
  lines: string[];
  /** null when the words fit; otherwise why not. */
  reason: null | "cannot_print" | "does_not_fit";
}

type Sized = Pick<TextLayer | SenderLayer | DataLayer, "rect" | "font" | "maxPt" | "minPt" | "lineHeight" | "maxLines"> & Pick<TextSetting, "case" | "tracking">;
type UpperMap = NonNullable<Tokens["type"]["upperMap"]>;

/**
 * Schema 2's `case: "upper"` (tokens v3 on): each code point in a [lo, hi, to] range of tokens.type.upperMap becomes
 * to + (c - lo); every other code point prints as typed. Data, so every port sets the same capitals. Without "upper" the
 * text is returned as it is.
 */
export function caseWith(text: string, setting: Pick<TextSetting, "case">, upperMap: UpperMap | undefined): string {
  if (setting.case !== "upper") return text;
  if (!upperMap) throw new Error('case "upper" needs tokens.type.upperMap (tokens v3 on)');
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const r = upperMap.find(([lo, hi]) => cp >= lo && cp <= hi);
    out += r ? String.fromCodePoint(r[2] + (cp - r[0])) : ch;
  }
  return out;
}

/**
 * A word's width for a tracked layer, in thousandths of a font unit: each advance x 1000, plus tracking x unitsPerEm after
 * every code point (CSS letter-spacing, ReportLab charSpace). All integers, so `units * pt <= w * upem * 1000` is exact.
 * null when the font has no glyph for one of its code points.
 */
function trackedUnits(advances: Record<string, number>, s: string, trackingUpem: number): number | null {
  let u = 0;
  for (const ch of s) {
    const a = advances[String(ch.codePointAt(0))];
    if (a === undefined) return null;
    u += a * 1000 + trackingUpem;
  }
  return u;
}

/**
 * Whether one word, as printed in the layer (its case and tracking), is wider than the layer at `pt`: true or false, or
 * null when the font cannot print it. Measured as fitTextWith measures the same layer (a layer with neither setting exactly
 * as schema 1 always has).
 */
export function wordWiderWith(layer: Sized, word: string, pt: number, fonts: Fonts, upperMap?: UpperMap): boolean | null {
  const face = fonts.fonts[layer.font];
  if (!face) throw new Error(`no font ${layer.font} in fonts v${fonts.fontsVersion}`);
  const w = caseWith(word, layer, upperMap);
  if (layer.tracking === undefined && layer.case === undefined) {
    const u = unitsOf(face.advances, w);
    return u === null ? null : u * pt > layer.rect.w * face.unitsPerEm;
  }
  const u = trackedUnits(face.advances, w, (layer.tracking ?? 0) * face.unitsPerEm);
  return u === null ? null : u * pt > layer.rect.w * face.unitsPerEm * 1000;
}

/** A label (schema 2): its fixed words on one line at its pt, as printed (case, tracking), fit its rect's width, and the rect holds the line (pt x 1.25). */
export function labelFitsWith(l: LabelLayer, fonts: Fonts, upperMap?: UpperMap): boolean {
  const wider = wordWiderWith({ ...l, maxPt: l.pt, minPt: l.pt, lineHeight: 1.25, maxLines: 1 }, l.text, l.pt, fonts, upperMap);
  return wider === false && l.pt * 1.25 <= l.rect.h;
}

/**
 * The worst-case words of n characters for a limit (vectors/fit.json, as the note's 320 is shown): the first n characters
 * of "Mmm wow Mmm wow ...", with a final space made "M", so countChars is exactly n.
 */
export function worstCaseText(n: number): string {
  const s = "Mmm wow ".repeat(Math.ceil(Math.max(n, 0) / 8) + 1).slice(0, Math.max(n, 0));
  return s.endsWith(" ") ? s.slice(0, -1) + "M" : s;
}

/** The width of s in font units, or null if the font has no glyph for one of its code points. */
export function unitsOf(advances: Record<string, number>, s: string): number | null {
  let u = 0;
  for (const ch of s) {
    const a = advances[String(ch.codePointAt(0))];
    if (a === undefined) return null;
    u += a;
  }
  return u;
}

export function fitTextWith(layer: Sized, text: string, fonts: Fonts, upperMap?: UpperMap): Fit {
  const face = fonts.fonts[layer.font];
  if (!face) throw new Error(`no font ${layer.font} in fonts v${fonts.fontsVersion}`);
  if (layer.tracking !== undefined || layer.case !== undefined) return fitSet(layer, caseWith(text, layer, upperMap), face);
  const upem = face.unitsPerEm;
  const words = text === "" ? [] : text.split(" ");
  const wordUnits: number[] = [];
  for (const w of words) {
    const u = unitsOf(face.advances, w);
    if (u === null) return { fits: false, pt: null, lines: [], reason: "cannot_print" };
    wordUnits.push(u);
  }
  const space = face.advances["32"]!;
  const limit = layer.rect.w * upem;

  for (let pt = layer.maxPt; pt >= layer.minPt; pt -= 0.5) {
    const lines: string[] = [];
    let cur: string[] | null = null;
    let curUnits = 0;
    let ok = true;
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!, wu = wordUnits[i]!;
      if (wu * pt > limit) { ok = false; break; }
      if (cur === null) { cur = [w]; curUnits = wu; }
      else if ((curUnits + space + wu) * pt <= limit) { cur.push(w); curUnits += space + wu; }
      else { lines.push(cur.join(" ")); cur = [w]; curUnits = wu; }
    }
    if (ok && cur !== null) lines.push(cur.join(" "));
    if (ok && lines.length <= layer.maxLines && lines.length * pt * layer.lineHeight <= layer.rect.h) return { fits: true, pt, lines, reason: null };
  }
  return { fits: false, pt: null, lines: [], reason: "does_not_fit" };
}

/**
 * Schema 2's fit (a layer with `case` or `tracking`): the same rule as fitTextWith, on the words as printed (case applied
 * first), with every width in thousandths of a font unit (trackedUnits; the space is tracked as any character is), so the
 * comparison stays exact. A schema 1 layer never comes here, so A-D fit exactly as they always have.
 */
function fitSet(layer: Sized, text: string, face: NonNullable<Fonts["fonts"]["display"]>): Fit {
  const upem = face.unitsPerEm;
  const tu = (layer.tracking ?? 0) * upem;
  const words = text === "" ? [] : text.split(" ");
  const wordUnits: number[] = [];
  for (const w of words) {
    const u = trackedUnits(face.advances, w, tu);
    if (u === null) return { fits: false, pt: null, lines: [], reason: "cannot_print" };
    wordUnits.push(u);
  }
  const space = face.advances["32"]! * 1000 + tu;
  const limit = layer.rect.w * upem * 1000;
  for (let pt = layer.maxPt; pt >= layer.minPt; pt -= 0.5) {
    const lines: string[] = [];
    let cur: string[] | null = null;
    let curUnits = 0;
    let ok = true;
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!, wu = wordUnits[i]!;
      if (wu * pt > limit) { ok = false; break; }
      if (cur === null) { cur = [w]; curUnits = wu; }
      else if ((curUnits + space + wu) * pt <= limit) { cur.push(w); curUnits += space + wu; }
      else { lines.push(cur.join(" ")); cur = [w]; curUnits = wu; }
    }
    if (ok && cur !== null) lines.push(cur.join(" "));
    if (ok && lines.length <= layer.maxLines && lines.length * pt * layer.lineHeight <= layer.rect.h) return { fits: true, pt, lines, reason: null };
  }
  return { fits: false, pt: null, lines: [], reason: "does_not_fit" };
}
