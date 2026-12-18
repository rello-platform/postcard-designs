import type { DesignEntry, FillKey, FillValues, Fonts, Tokens } from "./types.js";
/** Unicode code points after NFC (an emoji is 1; "e" + a combining accent is 1). */
export declare function countChars(text: string): number;
/**
 * Every whitespace code point becomes a space; then the removed code points (controls, zero-width, bidi, BOM, soft hyphen)
 * go; then runs of spaces collapse to one and the ends are trimmed; then NFC (last, so removing an invisible character
 * between a letter and its accent still composes them). `<`, `>` and `&` are kept as text.
 */
export declare function sanitizeWith(text: string, words: Tokens["words"]): string;
/**
 * The lender words' case-fold, as data (H-2664): each [lo, hi, to] in tokens.words.lenderFold maps a code point c in lo..hi
 * to to + (c - lo); every other code point is kept. One table, so the TypeScript and Python ports fold exactly the same
 * characters (vectors/sanitize.json "lenderFold" and the lender checkWords cases pin it).
 */
export declare function lenderFoldWith(text: string, fold: Tokens["words"]["lenderFold"]): string;
export interface WordProblem {
    code: "empty" | "line_break" | "too_long" | "unknown_fill" | "stray_brace" | "cannot_print" | "lender_words";
    /** The count ("61/60"), the token, the character, or the phrase. */
    detail: string;
    /** Words to show the agent. */
    message: string;
}
export interface WordCheck {
    ok: boolean;
    /** The sanitised words: what Rello saves and Report-Engine draws (before fills). */
    text: string;
    problems: WordProblem[];
}
export declare function checkWordsWith(entry: DesignEntry, field: "headline" | "note", text: string, tokens: Tokens, fonts: Fonts): WordCheck;
export declare function fillWordsWith(text: string, values: FillValues, words: Tokens["words"]): string;
export interface PrintedWords {
    /** The words printed in the slot. */
    text: string;
    pt: number;
    lines: string[];
    /** Report-Engine's render fact: the agent's words (with fills), or the entry's default. */
    words: "as_sent" | "default_used";
    /** Why the default was used: the words were refused by checkWords, were empty after the fills, or fit at no size. */
    why: null | "refused" | "empty" | "does_not_fit";
    /** Fills in the words whose value could not print in this slot, dropped as if missing (rule 2), in tokens order. */
    dropped: Array<{
        key: FillKey;
        reason: "cannot_print" | "too_wide";
    }>;
}
/**
 * The final-fallback rule (HA-3758, KA 1300; vectors/final.json states it in full): what a slot prints for one home.
 *   1. The words are checked (checkWords). Refused words print the default (rule 3).
 *   2. Each fill whose token is in the words and whose value is a value (fillWords' own rule) is tested in the slot's font:
 *      a value with a code point the font lacks ("cannot_print"), or with a word wider than the slot at minPt
 *      ("too_wide"), is dropped as if missing, and the fill rule re-reads the sentence without it.
 *   3. Words empty after the fills (a field that is only a token, rule 4), or that fit at no size, print the entry's
 *      default for the mailing's kind with every fill missing. The validator proves that is not empty and fits.
 * Nothing here holds a card: there is always something to print.
 */
export declare function printedWordsWith(entry: DesignEntry, kind: "farm" | "sphere", field: "headline" | "note", text: string, values: FillValues, tokens: Tokens, fonts: Fonts): PrintedWords;
//# sourceMappingURL=words.d.ts.map