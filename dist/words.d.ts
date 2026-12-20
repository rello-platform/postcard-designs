import type { DesignEntry, Fill, FillKey, FillValues, Fonts, Layer, TextLayer, Tokens } from "./types.js";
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
    code: "empty" | "line_break" | "too_long" | "unknown_fill" | "stray_brace" | "cannot_print" | "lender_words" | "zip_low";
    /** The count ("61/60"), the token, the character, the phrase, or the ZIP ("{zip}" or its five digits). */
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
/**
 * The agent's fields: the picture side's headline, the message side's note, the message side's legal words (RO-5), and
 * (entry schema 2) each `words` layer's field, by its name.
 */
export type WordField = "headline" | "note" | "legal" | (string & {});
/** The fills a field may use: the agent's in the legal words, the home's in the headline and the note. */
export declare function fillsFor(field: WordField, words: Tokens["words"]): Fill[];
/** The text layer a field is set in: the headline, note or legal slot, or (schema 2) the `words` layer of that field. */
export declare function slotOf(entry: DesignEntry, field: WordField): TextLayer;
/**
 * USPS (KA 1494): a message-side slot reaching below the entry's own tokens' zipRule line. checkWords refuses a typed ZIP in
 * it, and printedWords refuses one a fill brings in (AUDIT 160 HA-4154): one predicate for both, so they cannot drift.
 */
export declare function lowSlot(entry: DesignEntry, layer: Layer, tokens: Tokens): boolean;
/** USPS state, district, territory and military codes (Publication 28, appendix B), for zipAfterFills rule 2. */
export declare const USPS_STATES: readonly string[];
/**
 * AUDIT 160 HA-4154 (KA 1524 ruling, shape (b)), corrected by HA-4165 (the governing wording): does text, exactly as it
 * prints (the fills put in and the layer's case transform applied: printedWords passes it so), carry a ZIP? Yes when one of
 * these is a whole token (no ASCII letter or digit touching it on either side):
 *   1. the mailing's own ZIP fill (`zip`, five digits), when one is supplied and is a value the fill rule takes;
 *   2. a USPS state code in either case ("UT", "ut", "Ut"), one space, five digits, optionally -four ("UT 84070",
 *      "ut 84070-1234");
 *   3. any five digits, a hyphen, four digits ("84070-1234").
 * A bare five-digit run on its own (a house or unit number: "14820 S 2700 W") is not one. This reads only what fills bring in:
 * checkWords' rule for typed words (every five-digit run) is unchanged. "Either case" is spelled out letter by letter as
 * ASCII classes ([Uu][Tt]), never a regex case-blind flag: Python's re.IGNORECASE also matches the long s and the dotless i to
 * ASCII letters and JavaScript's /i does not, so the two ports would disagree on those.
 */
export declare function zipAfterFills(text: string, values: FillValues | null | undefined, words: Tokens["words"]): boolean;
/**
 * Checks an agent's words for a slot. The legal words (RO-5, RE-37) are checked as the note is, except: cleared words are
 * valid (they print no legal line); the limit is tokens.words.legalMaxChars; the fills are the agent's; and words are never
 * refused for what they say (no lender-words check).
 */
export declare function checkWordsWith(entry: DesignEntry, field: WordField, text: string, tokens: Tokens, fonts: Fonts): WordCheck;
export declare function fillWordsWith(text: string, values: FillValues, words: Tokens["words"], fills?: Fill[]): string;
export interface PrintedWords {
    /** The words printed in the slot; "" only for cleared legal words, which print no legal line. */
    text: string;
    /** null only when nothing prints (cleared legal words). */
    pt: number | null;
    lines: string[];
    /** Report-Engine's render fact: the agent's words (with fills), or the entry's default. */
    words: "as_sent" | "default_used";
    /**
     * Why the default was used: the words were refused by checkWords (or, in a low slot, carried a ZIP a fill brought in:
     * zipAfterFills, HA-4154), were empty after the fills, held lender words after the fills (HA-3772; not in the legal words),
     * or fit at no size.
     */
    why: null | "refused" | "empty" | "lender_words" | "does_not_fit";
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
 *   3. Words empty after the fills (a field that is only a token, rule 4), that hold lender words after the fills (HA-3772),
 *      that carry a ZIP a fill brought into a low slot (AUDIT 160 HA-4154, zipAfterFills: why "refused"), or that fit at no
 *      size, print the entry's default for the mailing's kind with every fill missing. The validator proves that is not
 *      empty and fits.
 * The legal words (RO-5, RE-37) differ in three ways: cleared words print nothing (text "", pt null, no lines); there is
 * no lender-words check; and their default is tokens.words.legalDefault, filled by steps 2-3 with the same values (the
 * agent's name and licence stay), or with every fill missing if that does not fit or carries a ZIP a fill brought into the
 * low slot (the validator proves this one fits).
 * Nothing here holds a card: there is always something to print.
 */
export declare function printedWordsWith(entry: DesignEntry, kind: "farm" | "sphere", field: WordField, text: string, values: FillValues, tokens: Tokens, fonts: Fonts): PrintedWords;
//# sourceMappingURL=words.d.ts.map