// Fitting words into a text slot (vectors/fit.json says the rule in full; its expectations come from an independent
// Python reference). Width is the sum of the font's advance widths, no kerning: Report-Engine draws with ReportLab, which
// does not kern, so the preview, this check and the print agree. Comparisons are made in font units times points, where
// every quantity is an integer or a multiple of 0.5, so they are exact in binary floating point in any language.
//
// fitText never throws on words (HA-3758 rule 1): a code point the font has no glyph for makes the words unfit, with the
// reason "cannot_print". Words that fit at no size are unfit with the reason "does_not_fit".

import type { Fonts, SenderLayer, TextLayer } from "./types.js";

export interface Fit {
  fits: boolean;
  /** The largest size that fits, or null. */
  pt: number | null;
  lines: string[];
  /** null when the words fit; otherwise why not. */
  reason: null | "cannot_print" | "does_not_fit";
}

type Sized = Pick<TextLayer | SenderLayer, "rect" | "font" | "maxPt" | "minPt" | "lineHeight" | "maxLines">;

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

export function fitTextWith(layer: Sized, text: string, fonts: Fonts): Fit {
  const face = fonts.fonts[layer.font];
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
