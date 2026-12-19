/**
 * Types for the postcard design catalogue (RE-36 §4.1).
 *
 * Units are PDF points (1/72 in). Every rect is placed on the TRIM (9 x 6 in = 648 x 432 pt), origin at the trim's
 * top-left corner, y growing downward. A layer with `bleed: true` has each edge that lies on the trim edge extended out to
 * the bleed edge when drawn (tokens.geometry.bleed); its rect itself stays inside the trim.
 */
/** "#RRGGBB" (upper-case hex), or a reference to the chosen colour set: "@bg", "@ink", "@accent". */
export type Colour = string;
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}
export type FontKey = "display" | "text" | "textBold";
export interface FillLayer {
    type: "fill";
    id: string;
    rect: Rect;
    colour: Colour;
    bleed: boolean;
    radius?: number;
}
export interface PhotoLayer {
    type: "photo";
    id: string;
    rect: Rect;
    bleed: boolean;
}
/** Black (tokens.fade.colour), alpha tokens.fade.maxAlpha at `edge`, falling linearly to 0 at the opposite edge. */
export interface FadeLayer {
    type: "fade";
    id: string;
    rect: Rect;
    edge: "top" | "bottom";
    bleed: boolean;
}
export type TextSlotName = "headline" | "note" | "credit" | "legal";
interface SizedText {
    rect: Rect;
    font: FontKey;
    colour: Colour;
    /** Largest size tried, in pt; sizes step down by 0.5 pt to minPt. Both are multiples of 0.5. */
    maxPt: number;
    minPt: number;
    /** Line advance as a multiple of the size. */
    lineHeight: number;
    maxLines: number;
}
export interface TextLayer extends SizedText {
    type: "text";
    id: string;
    slot: TextSlotName;
    /** headline and note only: the agent's words, counted by countChars as typed (a fill token counts as typed). */
    maxChars?: number;
    /** credit only: the words drawn, with {photographer} replaced by the photographer's name. */
    template?: string;
}
export interface QrLayer {
    type: "qr";
    id: string;
    /** The code's modules (a square). */
    rect: Rect;
    /**
     * The white tile behind the code: the code plus its quiet zone on every side, plus the caption band below. Its corners
     * are rounded by `radius` (at most half the short side). The quiet square (the code grown by 4 modules at the 21-module
     * worst case) and the caption lie inside the ROUNDED shape, corner arcs included.
     */
    tile: {
        rect: Rect;
        colour: Colour;
        radius: number;
    };
    caption: {
        text: string;
        rect: Rect;
        font: FontKey;
        pt: number;
        colour: Colour;
    };
}
/** The agent's identity: "nameAndBrokerage" ("{name} · {brokerage}") on the picture side, "contact" (that, then the phone) on the message side. */
export interface SenderLayer extends SizedText {
    type: "sender";
    id: string;
    content: "nameAndBrokerage" | "contact";
}
/**
 * The Equal Housing house mark (RO-5): the house only, no lettering in it (the words are in the legal text, so nothing
 * prints under 6 pt). The renderer draws it in `rect` in `colour`; the agent turns it off with `equalHousingLogo: false`,
 * and nothing else moves.
 */
export interface MarkLayer {
    type: "mark";
    id: string;
    mark: "equalHousing";
    rect: Rect;
    colour: Colour;
}
export type Layer = FillLayer | PhotoLayer | FadeLayer | TextLayer | QrLayer | SenderLayer | MarkLayer;
export type LayerType = Layer["type"];
export interface ColourSet {
    id: string;
    name: string;
    bg: string;
    ink: string;
    accent: string;
}
export type PhotoSlot = {
    mode: "none";
} | {
    mode: "required" | "optional";
    fallbackColour: Colour;
    minEffectivePpi: number;
};
export interface Words {
    headline: string;
    note: string;
}
export interface DesignEntry {
    id: string;
    key: string;
    name: string;
    version: number;
    /** The tokens version this entry is drawn with: catalogue/tokens.v<cardTokens>.json, pinned in published.lock.json. */
    cardTokens: number;
    description: string;
    photoSlot: PhotoSlot;
    colourSets: ColourSet[];
    front: {
        layers: Layer[];
    };
    back: {
        layers: Layer[];
    };
    defaults: {
        farm: Words;
        sphere: Words;
    };
}
export interface Tokens {
    cardTokens: number;
    /** The fonts these tokens draw with: catalogue/fonts.v<fontsVersion>.json, pinned in published.lock.json. */
    fontsVersion: number;
    units: "pt";
    geometry: {
        trimW: number;
        trimH: number;
        bleed: number;
        safeInset: number;
        textMargin: number;
    };
    type: {
        minPt: number;
    };
    fade: {
        colour: string;
        maxAlpha: number;
    };
    contrast: {
        minRatio: number;
        cardStock: string;
    };
    qr: {
        minIn: number;
        quietZoneModules: number;
        fewestModules: number;
        tileColour: string;
    };
    noArtZones: {
        back: Array<{
            name: string;
            rect: Rect;
            source: string;
        }>;
    };
    /**
     * USPS: no state or ZIP lower than 2.75 in from the bottom of the message side (tokens v2 on; v1 has none). A message-side text
     * slot whose rect reaches below `belowY` (y > belowY, on the trim) may not carry {zip}, a typed 5-digit ZIP or "XX 12345":
     * checkWords refuses it at save with `message`. Data, so a design moves its slot and the rule follows; never per-design code.
     */
    zipRule?: {
        belowY: number;
        message: string;
        source: string;
    };
    words: {
        /** Code-point ranges [lo, hi] that sanitising turns into one space (runs collapse). */
        whitespace: Array<[number, number]>;
        /** Code-point ranges [lo, hi] that sanitising removes (after whitespace is mapped). */
        removed: Array<[number, number]>;
        /** Refused in an agent's words, matched in the sanitised text folded by lenderFold. */
        lenderPhrases: string[];
        /** The case-fold for lender words, as data (H-2664): each [lo, hi, to] maps a code point c in lo..hi to to + (c - lo); every other code point is kept. */
        lenderFold: Array<[number, number, number]>;
        /** Code-point ranges [lo, hi] that are a typed line break: refused in a headline (one line as typed), a space in a note. */
        lineBreaks: Array<[number, number]>;
        lenderSource: string;
        /** The home's fills, in the headline and the note. */
        fills: Fill[];
        /** The agent's fills, in the legal words only (RO-5, RE-37). */
        legalFills: Fill[];
        /** The legal words a new agent starts with (RO-5, Kelly 2026-12-18); the agent may change or clear them. */
        legalDefault: string;
        /**
         * The one limit on the legal words: the largest countChars whose worst-case string (vectors/fit.json: the first n
         * characters of "Mmm wow Mmm wow ...", a final space made "M") fits every entry's legal slot at >= 6 pt. The validator
         * proves it fits; vectors/fit.json shows n + 1 does not.
         */
        legalMaxChars: number;
        /**
         * The bracket and quote pairs [open, close] a drop may leave empty (AUDIT 120 P4, KA 1349 ruling 3): in the drop's own
         * sentence, a pair left holding only spaces and punctuation goes with what it holds; a typed pair with no drop in it is
         * never touched. A sentence end is recognised after their closing characters.
         */
        dropPairs: Array<[string, string]>;
    };
}
/**
 * A fill: its token, the value's key, its cap (countChars) and an optional pattern. `phrases` are exact text holding the
 * token that drops with it when it has no value, longest first, before the token's own rule. A phrase drops by the token's
 * rule (with a ", " or a space that joined it), every occurrence ("License #{number}"); a phrase with `replace` is instead
 * replaced by that text, only where a sentence starts with it: the default's own casing, as data, since the rule never
 * re-cases ("{agent name}, real estate agent" -> "Real estate agent"; AUDIT 120 P4, KA 1349 ruling 1). No phrase holds
 * . ! ? or starts or ends with a space (ruling 2: a drop never crosses its sentence).
 */
export interface FillPhrase {
    text: string;
    replace?: string;
}
/** A fill; its phrases are FillPhrase (above). */
export interface Fill {
    token: string;
    key: FillKey;
    maxChars: number;
    pattern?: string;
    phrases?: FillPhrase[];
}
export type FillKey = "firstName" | "street" | "zip" | "agentName" | "brokerage" | "licenseNumber";
export type FillValues = Partial<Record<FillKey, string | null | undefined>>;
export interface FontFace {
    family: string;
    weight: number;
    reportEngineName: string;
    sourceUrl: string;
    sourceSha256: string;
    woff2: string;
    woff2Sha256: string;
    licence: string;
    unitsPerEm: number;
    /** Code point (decimal string) → advance width in font units. Only these code points can be printed. */
    advances: Record<string, number>;
}
export interface Fonts {
    fontsVersion: number;
    fonts: Record<FontKey, FontFace>;
}
export interface PublishedLock {
    lockVersion: number;
    /** "<id>@<version>" → sha256 (hex) of the entry's canonical JSON. */
    entries: Record<string, string>;
    /** "catalogue/tokens.v<n>.json" and "catalogue/fonts.v<n>.json" → sha256 (hex) of the file's canonical JSON. Immutable, as entries are. */
    files: Record<string, string>;
}
/**
 * catalogue/retired.v1.json: the "<id>@<version>" the picker no longer offers. Outside the hashed entries, so retiring a
 * version never changes its sha (an approval's pin). It may only grow (scripts/lock-history.ts, test (2)).
 */
export interface Retired {
    retired: string[];
}
export interface Catalogue {
    /** The LATEST tokens file. An entry is drawn, validated and checked with `tokenSets[entry.cardTokens]`, never with this. */
    tokens: Tokens;
    /** Every tokens file the catalogue holds, by its cardTokens number. */
    tokenSets: Record<number, Tokens>;
    fonts: Fonts;
    designs: DesignEntry[];
    lock: PublishedLock;
    /** catalogue/retired.v1.json's list. */
    retired: string[];
}
export interface Problem {
    code: string;
    /** Where: "A@1 front headline", "tokens", … */
    where: string;
    message: string;
}
export {};
//# sourceMappingURL=types.d.ts.map