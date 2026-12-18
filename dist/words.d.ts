import type { DesignEntry, FillValues, Fonts, Tokens } from "./types.js";
/** Unicode code points after NFC (an emoji is 1; "e" + a combining accent is 1). */
export declare function countChars(text: string): number;
/**
 * Every whitespace code point becomes a space; then the removed code points (controls, zero-width, bidi, BOM, soft hyphen)
 * go; then runs of spaces collapse to one and the ends are trimmed; then NFC (last, so removing an invisible character
 * between a letter and its accent still composes them). `<`, `>` and `&` are kept as text.
 */
export declare function sanitizeWith(text: string, words: Tokens["words"]): string;
export interface WordProblem {
    code: "empty" | "too_long" | "unknown_fill" | "cannot_print" | "lender_words";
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
/**
 * The fills, with the mockup's drop-out rule (vectors/fill.json says it in full). A value that is missing, empty after
 * sanitising, longer than its cap or off its pattern is no value, and its token drops out with its joining space and a
 * comma that only served it. Present tokens are replaced in one pass, so a value is never read again for fills. The card
 * is never held for a missing value.
 */
export declare function fillWordsWith(text: string, values: FillValues, words: Tokens["words"]): string;
//# sourceMappingURL=words.d.ts.map