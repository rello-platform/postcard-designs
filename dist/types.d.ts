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
/** v1's three faces (every fonts file holds them, byte-equal), and fonts v2's fifteen static instances (tokens v3 on). */
export type FontKey = "display" | "text" | "textBold" | "jost" | "jostMedium" | "jostSemiBold" | "cgMedium" | "cgMediumItalic" | "cgSemiBold" | "cgSemiBoldItalic" | "bodoniItalic" | "bodoniMedium" | "bodoniMediumItalic" | "manrope" | "manropeMedium" | "manropeSemiBold" | "manropeBold" | "pinyon";
/**
 * Entry schema 2 (tokens v3 on): the data slots a card request may carry. Each one is OPTIONAL: present, it prints; absent
 * (or unusable), its layer is left out, with every layer whose `onlyWith` names it, and the rest of the card prints. Never a
 * held card, never an invented value (KA 1494, 2026-12-20). README "Data slots" names the request field that feeds each.
 */
export type DataTextSlot = "homeStreet" | "homePlace" | "homeValue" | "lastSale" | "taxBill" | "agentEmail" | "listingStreet" | "listingPlace" | "listingFacts" | "listingPrice";
export type DataImageSlot = "agentPortrait" | "agentLogo" | "listingPhoto1" | "listingPhoto2";
export type DataChartSlot = "salesByMonth";
export type DataSlot = DataTextSlot | DataImageSlot | DataChartSlot;
/** Schema 2 only: how a line of words is set. Each is optional; absent = as schema 1 (as typed, no tracking, left, top). */
export interface TextSetting {
    /** "upper": a-z and the Latin-1 lower-case letters print as capitals, by tokens.type.upperMap (data, one table for both ports). */
    case?: "upper";
    /** Letter spacing in 1/1000 em, added after every character (CSS letter-spacing, ReportLab charSpace). An integer >= 0. */
    tracking?: number;
    align?: "left" | "center" | "right";
    /** Where the lines sit in the rect: "top" (default) or "bottom" (the legal line, so a short one sits low). */
    valign?: "top" | "bottom";
}
export interface FillLayer {
    type: "fill";
    id: string;
    rect: Rect;
    colour: Colour;
    bleed: boolean;
    radius?: number;
    /** Schema 2: drawn only when this data slot prints (a caption's rule, a ring's backdrop). */
    onlyWith?: DataSlot;
}
/** Schema 2: a photo's rounded corners. "top" rounds the two top corners only (radius = half the width makes an arch). */
export interface Clip {
    radius: number;
    corners: "all" | "top";
}
export interface PhotoLayer {
    type: "photo";
    id: string;
    rect: Rect;
    bleed: boolean;
    /** Schema 2: the photo is clipped to this rounded shape. */
    clip?: Clip;
    /** Schema 2: printed in black and white (luminance), whatever the photo. */
    mono?: boolean;
}
/** Black (tokens.fade.colour), alpha tokens.fade.maxAlpha at `edge`, falling linearly to 0 at the opposite edge. */
export interface FadeLayer {
    type: "fade";
    id: string;
    rect: Rect;
    edge: "top" | "bottom";
    bleed: boolean;
}
/**
 * headline, note: the agent's words the card request carries today (design.headline, design.note). credit, legal: printed by
 * the engine. Schema 2 adds "words": more of the agent's words, each named by its layer's `field` (a kicker, a call to
 * action...); every one is editable, and the entry's default prints when the request has none.
 */
export type TextSlotName = "headline" | "note" | "credit" | "legal" | "words";
interface SizedText extends TextSetting {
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
    /** words only (schema 2): the field's name, lower camel case; its default is defaults.<kind>.<field>. */
    field?: string;
    /** words only (schema 2): printed only when this data slot prints ("Offered at" beside the price). */
    onlyWith?: DataSlot;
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
    /** Required in schema 1; optional in schema 2 (a design whose call to action sits beside the code). */
    caption?: {
        text: string;
        rect: Rect;
        font: FontKey;
        pt: number;
        colour: Colour;
    };
}
/**
 * The agent's identity, from the card request's sender (the engine's one rule for an agent's text): "nameAndBrokerage"
 * ("{name} · {brokerage}"), "contact" (that, then the phone). Schema 2 adds "name", "phone" and "brokerage" alone, and
 * "brokerageAndPhone" ("{brokerage} · {phone}"); a part the request lacks leaves no " · " behind, and a layer with nothing
 * to print is left out.
 */
export interface SenderLayer extends SizedText {
    type: "sender";
    id: string;
    content: "nameAndBrokerage" | "contact" | "name" | "phone" | "brokerage" | "brokerageAndPhone";
}
/** Schema 2: fixed words the agent does not edit (the "01" of a numbered list, a figure's caption). One line at `pt`. */
export interface LabelLayer extends TextSetting {
    type: "label";
    id: string;
    text: string;
    rect: Rect;
    font: FontKey;
    pt: number;
    colour: Colour;
    onlyWith?: DataSlot;
}
/**
 * Schema 2: a figure from the card request (DataTextSlot), set as the words are (largest size that fits, down to minPt).
 * Absent, or fitting at no size: left out. `blur`: drawn blurred (the real figure, never a made-up one: KA 1494).
 */
export interface DataLayer extends SizedText {
    type: "data";
    id: string;
    data: DataTextSlot;
    blur?: boolean;
}
/**
 * Schema 2: a picture from the card request (DataImageSlot). "cover" fills the rect (cropped to its centre); "contain" fits
 * inside it at `align`. "circle" clips it to the circle in the (square) rect; `ring` is a circle `gap` pt outside it, drawn
 * only with the picture. Absent: left out, ring and all.
 */
export interface ImageLayer {
    type: "image";
    id: string;
    data: DataImageSlot;
    rect: Rect;
    fit: "cover" | "contain";
    shape: "rect" | "circle";
    align?: "left" | "center" | "right";
    /** The circle `gap` pt outside the picture's circle (to the stroke's centre), `width` wide. */
    ring?: {
        colour: Colour;
        width: number;
        gap: number;
    };
    /** As a photo's: edges on the trim run out to the bleed edge. */
    bleed?: boolean;
}
/**
 * Schema 2: the request's monthly figures (DataChartSlot) as `bars` bars, oldest first, the last in `highlight`; each bar's
 * height is its share of the largest. Fewer figures than bars: the bars on the left are left out. None: left out.
 */
export interface ChartLayer {
    type: "chart";
    id: string;
    data: DataChartSlot;
    rect: Rect;
    bars: number;
    gap: number;
    colour: Colour;
    highlight: Colour;
    radius: number;
}
/** Schema 2: an outline. "arch": straight sides and a half-circle top, open at the bottom (the rect's width is its diameter). */
export interface FrameLayer {
    type: "frame";
    id: string;
    rect: Rect;
    shape: "rect" | "ellipse" | "arch";
    colour: Colour;
    width: number;
    bleed: boolean;
    onlyWith?: DataSlot;
}
/**
 * Schema 2: a line from `start` through `segments`, each a point [x, y] (a straight line to it) or a cubic Bézier
 * [c1x, c1y, c2x, c2y, x, y]. `dash` [on, off] in pt; `head`: an arrowhead at the end (two 6 pt strokes at ±0.5 rad).
 */
export interface StrokeLayer {
    type: "stroke";
    id: string;
    start: [number, number];
    segments: number[][];
    colour: Colour;
    width: number;
    dash?: [number, number];
    head?: boolean;
    onlyWith?: DataSlot;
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
export type Layer = FillLayer | PhotoLayer | FadeLayer | TextLayer | QrLayer | SenderLayer | MarkLayer | LabelLayer | DataLayer | ImageLayer | ChartLayer | FrameLayer | StrokeLayer;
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
/** headline and note; schema 2 adds one key per `words` field of the entry. */
export interface Words {
    headline: string;
    note: string;
    [field: string]: string;
}
/** Schema 2: what the card is for, so the picker offers it for that card type. */
export type CardType = "homeValues" | "justListed" | "neighbourIntro";
export interface DesignEntry {
    id: string;
    key: string;
    name: string;
    version: number;
    /** The tokens version this entry is drawn with: catalogue/tokens.v<cardTokens>.json, pinned in published.lock.json. */
    cardTokens: number;
    /** Schema 2 (tokens v3 on) only. */
    cardType?: CardType;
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
    /** upperMap (tokens v3 on): each [lo, hi, to] maps a code point c in lo..hi to to + (c - lo) for `case: "upper"`. */
    type: {
        minPt: number;
        upperMap?: Array<[number, number, number]>;
        upperSource?: string;
    };
    /** The entry schema these tokens validate (2 from tokens v3: the v2 design language). Absent = 1. */
    entrySchema?: number;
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
    /** fonts v2: "normal" or "italic". */
    style?: string;
    /** fonts v2: the variable font's axis values this static face was cut at. */
    instance?: Record<string, number>;
    /** fonts v2: the static TTF Report-Engine registers (fonts/ttf/), and its sha256. */
    ttf?: string;
    ttfSha256?: string;
}
/** A fonts file: v1 holds display, text and textBold; v2 holds those three byte-equal plus fifteen more. */
export interface Fonts {
    fontsVersion: number;
    fonts: Partial<Record<FontKey, FontFace>> & Record<"display" | "text" | "textBold", FontFace>;
}
export interface PublishedLock {
    lockVersion: number;
    /** "<id>@<version>" → sha256 (hex) of the entry's canonical JSON. */
    entries: Record<string, string>;
    /**
     * "catalogue/tokens.v<n>.json", "catalogue/fonts.v<n>.json" and "catalogue/upload-zones.v<n>.json" → sha256 (hex) of the
     * file's canonical JSON. Immutable, as entries are.
     */
    files: Record<string, string>;
}
/** An upload's page side ("front" the picture side, "back" the message side). */
export type UploadSide = "front" | "back";
/**
 * A zone printed over an uploaded side: painted `knockOutColour` (the zone, and the bleed beyond any edge it shares with the
 * trim), and the printer's address, postage and barcode printed there. `label` is a key of `UploadZones.labels`.
 */
export interface UploadCoverZone {
    name: string;
    rect: Rect;
    knockOut: "zone";
    label: "postal";
}
/**
 * Where the sender's legal sentence prints on an uploaded message side (OD-6). The words are drawn in `rect` inset by `inset`
 * on every side, from `maxPt` down to `minPt` (the 6 pt floor), lines `lineHeight` x pt apart, the block at the rect's
 * bottom-left; only a panel the size of the drawn lines plus `inset` on every side is painted `knockOutColour`
 * (knockOut "text"). `holdsLines`: the whole lines at `minPt` the inset rect holds. `worstCase`: the measured worst sentence.
 */
export interface UploadLegalStrip {
    rect: Rect;
    inset: number;
    font: FontKey;
    colour: Colour;
    minPt: number;
    maxPt: number;
    lineHeight: number;
    holdsLines: number;
    knockOut: "text";
    label: "legal";
    source: string;
    worstCase: {
        sentence: "agent";
        lines: number;
        source: string;
    };
}
/** What an uploaded side must be (RE-36 U-11 §3, the KA's rulings OD-1/2/3): the checks Rello makes at upload. */
export interface UploadAccept {
    kinds: Array<"pdf" | "png" | "jpeg">;
    maxBytes: number;
    pdfPages: number;
    /** The bleed size, inches. */
    sizeIn: {
        w: number;
        h: number;
    };
    /** The file's aspect may differ from sizeIn's by at most this fraction. */
    aspectTolerance: number;
    minEffectivePpi: number;
    bestPpi: number;
    minPx: {
        w: number;
        h: number;
    };
    bestPx: {
        w: number;
        h: number;
    };
    source: string;
}
/**
 * catalogue/upload-zones.v<n>.json: the zones printed over an agent's own design (RE-36 U-11, "Your own design"). Rects on the
 * TRIM (top-left origin, y down), as every rect in this package; `page` is the bleed page the file must be.
 */
export interface UploadZones {
    uploadZonesVersion: number;
    /** The tokens file the cover zones are copied from (its noArtZones.back, rect for rect) and whose zipRule the legal strip is below. */
    cardTokens: number;
    units: "pt";
    geometry: {
        trimW: number;
        trimH: number;
        bleed: number;
        safeInset: number;
    };
    page: {
        w: number;
        h: number;
    };
    accept: UploadAccept;
    front: {
        cover: UploadCoverZone[];
    };
    back: {
        cover: UploadCoverZone[];
        coverSource: string;
        legal: UploadLegalStrip;
    };
    knockOutColour: Colour;
    /** The words the preview prints on each kind of zone (never colour alone). */
    labels: {
        postal: string;
        legal: string;
    };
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
    /** The LATEST fonts file (v2 holds v1's three faces unchanged). An entry uses `fontSets[tokens.fontsVersion]`. */
    fonts: Fonts;
    /** Every fonts file the catalogue holds, by its fontsVersion. */
    fontSets: Record<number, Fonts>;
    designs: DesignEntry[];
    lock: PublishedLock;
    /** catalogue/retired.v1.json's list. */
    retired: string[];
    /** Every upload-zones file the catalogue holds, by its uploadZonesVersion (RE-36 U-11). */
    uploadZoneSets: Record<number, UploadZones>;
}
export interface Problem {
    code: string;
    /** Where: "A@1 front headline", "tokens", … */
    where: string;
    message: string;
}
export {};
//# sourceMappingURL=types.d.ts.map