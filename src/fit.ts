// Fitting words into a text slot (vectors/fit.json says the rule in full; its expectations come from an independent
// Python reference). Width is the sum of the font's advance widths, no kerning: Report-Engine draws with ReportLab, which
// does not kern, so the preview, this check and the print agree. Comparisons are made in font units times points, where
// every quantity is an integer or a multiple of 0.5, so they are exact in binary floating point in any language.

import type { Fonts, SenderLayer, TextLayer } from "./types.js";

export interface Fit {
  fits: boolean;
  /** The largest size that fits, or null. */
  pt: number | null;
  lines: string[];
}

type Sized = Pick<TextLayer | SenderLayer, "rect" | "font" | "maxPt" | "minPt" | "lineHeight" | "maxLines">;

export function fitTextWith(layer: Sized, text: string, fonts: Fonts): Fit {
  const face = fonts.fonts[layer.font];
  const upem = face.unitsPerEm;
  const units = (s: string): number => {
    let u = 0;
    for (const ch of s) {
      const a = face.advances[String(ch.codePointAt(0))];
      if (a === undefined) throw new Error(`fitText: ${face.family} has no glyph for ${JSON.stringify(ch)}; check the words first`);
      u += a;
    }
    return u;
  };
  const space = units(" ");
  const words = text === "" ? [] : text.split(" ");
  const wordUnits = words.map(units);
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
    if (ok && lines.length <= layer.maxLines && lines.length * pt * layer.lineHeight <= layer.rect.h) return { fits: true, pt, lines };
  }
  return { fits: false, pt: null, lines: [] };
}
