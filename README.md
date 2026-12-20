# @rello-platform/postcard-designs

The postcard design catalogue for the Rello platform (RE-36). It holds the shared tokens, the design entries an agent picks
from, the fonts, the word rules, and the test vectors that let Report-Engine's Python port prove it follows the same rules.

- **Rello** imports it (the designer, the word checks, the preview, the approval pin).
- **Report-Engine** vendors its JSON with a manifest and a freshness test, and draws each card from the pinned entry.
- No runtime call goes either way: both hold the same bytes at build time.

Spec: `RELLO TO BE BUILT/BUILD-|-WORKSTREAM/RELLO-HOME-INSIGHT/RE-36-DESIGNER-BUILD-SPEC-261218.md` (§4.1-§4.4, §6 U-1).

```sh
npm install "@rello-platform/postcard-designs@github:rello-platform/postcard-designs#v0.6.0"
```

The repo is public, so a `github:` install needs no token. `dist/` is committed, so an install builds nothing.

## What is in it

| Path | What |
|---|---|
| `catalogue/tokens.v1.json` | `cardTokens: 1`, drawn with `fontsVersion: 1`. Geometry in points on Stannp's 9 x 6 in trim (648 x 432 pt, 8.64 pt bleed, 9 pt safe inset). The 6 pt type floor. The fade (black, 0.55 at its dark edge). Contrast 4.5:1 on white card stock. The QR rules (0.9 in, 4 quiet modules, white). The message side's no-art zone (Stannp's address and indicia box). The word rules' character ranges, lender phrases, the lender case-fold table and fills. |
| `catalogue/tokens.v2.json` | `cardTokens: 2`: tokens v1 and nothing else changed, plus the **USPS barcode strip** in the message side's `noArtZones` (the bottom 0.625 in, from 4.75 in in from the right edge: x 306, y 387, w 342, h 45) and the **`zipRule`** line (2.75 in from the bottom, y 234) the ZIP rule reads. See "USPS clear zones". |
| `catalogue/tokens.v3.json` | `cardTokens: 3`: tokens v2 and nothing else changed, plus `fontsVersion: 2`, `entrySchema: 2` and `type.upperMap` (the capitals a `case: "upper"` line prints). See "Catalogue v2". |
| `catalogue/designs.json` | The entries, append-only: **A Summit, B Porch, C Canyon, D Bold**, at version 1 (each naming `cardTokens: 1`) and at version 2 (`cardTokens: 2`: the same layers, the divider stopped above the USPS strip); **E Ridgeline, F Daylight, G Almanac, H Keystone, I Open Door, J Hello** at version 1 (`cardTokens: 3`, entry schema 2: catalogue v2). |
| `catalogue/retired.v1.json` | The `id@version` the picker no longer offers: A@1-D@1 since v0.2.0. Outside the hashed entries; it only grows. |
| `catalogue/fonts.v1.json` | Per face: the source file and its sha256 (the same files Report-Engine pins), the woff2 sha256, the licence, and every printable code point's advance width. |
| `catalogue/fonts.v2.json` | fonts v1's three faces (the same metrics, plus `style`) and 15 more: Jost, Cormorant Garamond, Bodoni Moda, Manrope (static instances of their variable sources, `instance` names the axes) and Pinyon Script. Each new face has its source URL and sha256, the static TTF Report-Engine registers (`ttf`, `ttfSha256`), the woff2 and its sha256. |
| `catalogue/upload-zones.v1.json` | The zones printed over an agent's own uploaded card (RE-36 U-11, v0.6.0): the postal zones, the legal strip, their labels, and what a file must be. See "Your own design: upload zones". |
| `published.lock.json` | The sha256 of each published `(id, version)`'s canonical JSON, and of each published tokens, fonts and upload-zones file's (`files`). |
| `fonts/` | DM Serif Display Regular, Public Sans Regular and Bold (woff2, for Rello's preview), fonts v2's faces (woff2, and `fonts/ttf/` for the print), with their SIL OFL licences. |
| `vectors/fill.json`, `vectors/sanitize.json`, `vectors/fit.json`, `vectors/final.json` | The rules as cases with expected answers, computed by an independent Python reference. A port passes them all. |
| `src/` | The TypeScript (it runs in Node, a bundler or a browser: no `node:` import, no global but `JSON`). |

## The API

```ts
import {
  loadCatalogue, entry, entrySha256,          // the data, checked: every rule below, and every entry against the lock
  checkWords, sanitize, fillWords, countChars, // the agent's words (§4.3): headline, note and legal
  LEGAL_MAX_CHARS, LEGAL_DEFAULT,              // the legal words' one limit and their default (RO-5, RE-37)
  lenderFold,                                  // the lender words' case-fold (tokens.words.lenderFold)
  printedWords,                                // what a slot prints for one home: the final fallback (HA-3758)
  isSelectable,                                // whether the picker offers an entry (catalogue/retired.v1.json)
  tokensFor,                                   // the tokens file for a cardTokens number: an entry uses tokensFor(entry.cardTokens)
  uploadZones, uploadZonesProblems,            // the zones over an agent's own uploaded card (RE-36 U-11), and their rules
  fitText, layoutPoints,                       // sizes and rects for drawing
  validateEntry, lockProblems, lockHistoryProblems, contrastRatio, insideRounded, // the rules themselves
} from "@rello-platform/postcard-designs";

const a = entry("A", 2);                         // null when this catalogue has no such (id, version)
const pin = { designId: "A", designVersion: 1, entrySha256: entrySha256(a!) };
const r = checkWords(a!, "headline", text);      // { ok, text (sanitised), problems: [{ code, detail, message }] }
const filled = fillWords(r.text, { firstName: "Testfirst", street: "1482 E Sample Ridge Dr", zip: "84121" });
const fit = fitText(layoutPoints(a!).front.find((l) => l.id === "headline")!, filled); // { fits, pt, lines, reason }
// At render, one call does the whole rule, and never refuses a card:
const out = printedWords(a!, "farm", "headline", savedHeadline, { firstName, street, zip });
// { text, pt, lines, words: "as_sent" | "default_used", why, dropped: [{ key, reason }] }
// The agent's legal words, with the agent's fills; "" prints no legal line. The mark is an on/off:
const legal = printedWords(a!, "farm", "legal", savedLegal ?? LEGAL_DEFAULT, { agentName, brokerage, licenseNumber });
const drawn = layoutPoints(a!, undefined, { equalHousingLogo: false }); // the same layout without the mark
```

`loadCatalogue()` throws `CatalogueError` if any rule fails. The package's own tests make that impossible for a released
tag. Every function hands out copies, so a caller cannot change the catalogue.

## The design system

All numbers are points. Every rect is placed on the trim, with its origin at the trim's top-left and y growing downward.

A layer with `bleed: true` keeps its rect on the trim. Each edge that lies on the trim edge is pushed out to the bleed edge
when drawn (`layoutPoints` gives the `drawRect`).

**Six layer types, and nothing else**:

| Type | What it draws |
|---|---|
| `fill` | a colour |
| `photo` | the agent's photo, cover-cropped |
| `fade` | black from 0.55 at its `edge` down to 0 |
| `text` | a slot: `headline`, `note`, `credit` or `legal` |
| `qr` | the code on a white tile, with a caption |
| `sender` | the agent's name and brokerage, or the contact lines |
| `mark` | the Equal Housing house mark (the house only, no lettering), message side, beside the legal words; the agent may turn it off |

Layers draw in list order. **A new design is a new entry, never new code.**

Colours are `#RRGGBB`, or `@bg` / `@ink` / `@accent` from the colour set the agent picked.

What every entry must meet (`validateEntry`, run by `loadCatalogue`):

1. **The schema.** Every key is known. A headline and a note need `maxChars`. A QR layer needs its rect. `defaults` holds
   farm and sphere words. A photo entry has one photo layer and one 6 pt credit slot; a photo-less entry has neither.
2. **Fades.** Words over a photo sit over a fade, drawn after the photo, that covers the words.
3. **Size.** No printed text below 6 pt, the credit, legal lines and QR caption included. Sizes sit on a 0.5 pt grid.
4. **The QR code.** It is square and at least 0.9 in. Its quiet zone is 4 of the largest modules (the side over 21).
   It sits on white, inside the safe inset, and nothing is drawn over it. The quiet square (the code grown by the quiet
   zone) and the caption lie inside the tile's **rounded** white shape, corner arcs included (HA-3757); a radius is at
   most half the tile's short side. v1's tiles keep the mockup's 9 pt corners with a 17 pt margin round the 72 pt code
   (the corner needs 13.71 + 9 x (1 - 1/sqrt 2) = 16.35 pt).
5. **Placement.** Every non-bleed layer is inside the safe inset. Every bleed layer is on the trim. Nothing on the message
   side touches any of ITS OWN tokens' `noArtZones`: Stannp's address and indicia box (tokens v1 and v2) and, from tokens v2,
   the USPS barcode strip. An entry is checked against the tokens it names (`cardTokens`), so A@1-D@1 are never held to a
   strip their tokens never had. The Equal Housing mark is on the message side only, and touches no
   words (`mark_on_words`): turned off, nothing moves, and since nothing is placed or coloured by it, the layout without
   it is valid whenever the layout with it is (a test validates both).
6. **Contrast.** Each colour set's ink against its background is at least 4.5:1. So is every text and mark colour against
   each solid colour it can land on: a fill, a photo's fallback colour (the photo may be left out), or the white card stock.
7. **Default words.** Each entry's default words pass the word rules and, with every fill missing, are not empty and
   fit their slots: they are what the final fallback prints. **No default promises a fact a home may lack** (HA-3756): no
   value, worth, estimate or tax bill, because some homes (the audit's DC homes) have neither; a test checks every
   default with every set of fills for a home with no value and no tax bill.
8. **Tokens.** Each entry names its `cardTokens` version, and it is a tokens file the catalogue holds (`tokensFor`).

**v1 rulings (KA 1300, 2026-12-18):**
- **D-4:** the photo credit, "Front photo: {name} / Unsplash", prints on the message side as one line at 6 pt. It takes a
  second line only when the name doesn't fit on one (the slot holds 2); it is never dropped or cut (KA 14:45Z).
  `vectors/fit.json` has a usual name (one line) and a long one (two lines) for A-C.
- **D-5:** A-C have `photoSlot.mode: "required"`; D has `"none"`. With no photo key, only D can be chosen.
- **D-6:** a mailing with no design prints today's card. There is no neighbourhood-drawing fallback. The default words
  are reworded so every fill drops out whole (KA 1300, 12:56Z): the farm note says "your {street} home", not
  "your home at {street}", so a missing street reads "your home". `vectors/fill.json` asserts each default with all
  fills present, each missing alone, and all missing.
- **HA-3756 (KA 1300, AUDIT 120):** no default promises a fact the home may not have. The defaults are a true
  invitation. Farm: "Your home has its own page." / "Hi {first name}, your {street} home has its own free page with
  what's on record for it. Scan the front to see it." Sphere: "See your home's own free page." / "I set up a free home
  page for the people I know. Scan the front to see what's on record for yours." No default names a page section some
  pages lack either: "the {zip} market" was dropped (KA 14:45Z). An agent can still write their own words; only the
  defaults changed.
- **§4.3 "one line" (KA 14:45Z):** the typed headline holds no line break. The printed headline may wrap to its slot's
  `maxLines`, as most defaults do.

### Words

There are three fields: `headline` (60 characters), `note` (320) and `legal` (`LEGAL_MAX_CHARS`, below). A character is
a Unicode code point after NFC, and a fill counts as typed.

**Sanitising.** NFC, then the following, all done with the code-point ranges in `tokens.words`, so a port reads the same
data:
- every whitespace character becomes one space;
- controls, zero-width characters, bidi controls, the BOM and the soft hyphen are removed;
- `<`, `>` and `&` are kept as text.

**Refused at save:**
- an empty headline or note (cleared legal words are valid);
- a line break typed in a headline (code points in `tokens.words.lineBreaks`; a tab is a space; in a note a line break is a
  space);
- too many characters;
- an unknown `{...}`;
- a `{` or `}` that is not part of a whole `{...}` (`{foo{zip}}`, `{zip`, `zip}`, `{{zip}}`), each named once;
- a character the slot's font cannot print (named);
- lender words in a headline or note (Report-Engine's `LENDER_VOCABULARY`), matched on the sanitised text folded by `tokens.words.lenderFold`
  (H-2664): A-Z, U+0130 and U+0131 to `i`, U+017F to `s` (the letters Python's `IGNORECASE` also matches), and the
  fullwidth Latin letters, to lower-case ASCII. Nothing else is folded (`ß` stays `ß`). A port folds by the table, not by
  its own case rules; `vectors/sanitize.json` (`lenderFold` and the `lender:` checkWords cases) is the contract.
  **HA-3772:** the words are also read as the fill rule would print them with each subset of their fills missing, so
  `NM{first name}LS` (which prints `NMLS` with no first name) is refused when typed.

- **USPS (tokens v2 on; KA 1494):** a message-side text slot whose rect reaches below `tokens.zipRule.belowY` (y > 234,
  2.75 in from the bottom) may not carry `{zip}`, a typed 5-digit ZIP or "XX 12345": `zip_low`, with the words in
  `tokens.zipRule.message` ("ZIP codes go on the front or the top of the back: the post office reads the lower back for
  addresses."). See "USPS clear zones". What a fill brings in is read after the fills, by `printedWords` (AUDIT 160
  HA-4154, HA-4165): in such a slot, words that exactly as they print (after the fills and the layer's case transform)
  carry, as a whole token, the mailing's own `{zip}` value, a USPS state code in either case with one space and 5 digits
  (optionally -4: "UT 84070", "ut 84070-1234"; ASCII letters only) or any 5-4 digit run ("84070-1234") print the field's
  default (`why: "refused"`); the card still prints. A bare 5-digit run that a fill brings in (a house or
  unit number: "14820 S 2700 W") prints as sent.

Nothing else is checked (D-7).

**The legal words (RO-5, Kelly 2026-12-18; RE-37).** The message side's legal slot holds the agent's own words, prefilled
with `LEGAL_DEFAULT` (`tokens.words.legalDefault`): "{agent name}, real estate agent with {brokerage}. License #{number}.
Equal Housing Opportunity. Values are estimates." The agent may change or clear them; they are never refused for what they
say (no lender-words check), only for length, an unknown fill, a stray brace or a character the font can't print.
Cleared words print no legal line. The fills are the agent's (`tokens.words.legalFills`): `{agent name}` (64),
`{brokerage}` (96) and `{number}` (32). A fill's `phrases` drop with it, longest first: no brokerage drops "with
{brokerage}" and the space before it (so "real estate agent."; "Jane Beckwith {brokerage}." keeps "Beckwith"), and no licence number drops "License #{number}", which
leaves the sentence only "." so the whole sentence goes, also when the agent kept only that sentence (then the words are
empty and the default prints with the agent's name; HA-3774). With no agent name the default starts "Real estate agent":
that capital is data, the phrase "{agent name}, real estate agent" carrying its replacement text, used only where a
sentence starts with it (AUDIT 120 P4), because the rule itself never re-cases anything. `vectors/fill.json` has the default under all 8 subsets. **One limit:** `LEGAL_MAX_CHARS` = **575**, the largest count whose worst-case string (as for the
note: "Mmm wow ..." to n characters) fits every entry's legal slot at 6 pt or more; `vectors/fit.json` shows 575 fits on
A-D and 576 does not, and the Python reference measures it again on every verify. The text is drawn 253 pt wide, beside
the 24 pt Equal Housing mark.

**Fills.** `{first name}` (24 characters at most), `{street}` (48) and `{zip}` (5 digits). A fill with no value drops
out, with a comma that only served it. **HA-3774:** a fill's phrases drop longest first; a drop never leaves a sentence
that is only punctuation (a lone "." is removed with it). **AUDIT 120 P4-P5 (KA 1349), designed out:** the words a loan
officer types never change. One boundary function cuts the text into sentences, and the inside of each bracket or quote
pair (`tokens.words.dropPairs`) into its own sentences; every cleanup step asks the same function. Each drop works inside
its own sentence only. A phrase that starts or ends with a letter or digit matches only at a word boundary there, so "with
{brokerage}" never matches inside "Beckwith" (a bare token still fills inside a word). Drops that touch are one span,
which takes at most one adjoining space, and none when a letter, digit or fill touches it ("Hi {first name}{zip} today."
gives "Hi today.", "Hi Jane today." or "Hi 84121 today."); a comma the drop took stays when the next word needs it, at
most one, and never one from inside a pair the drop removed ("Hi ({zip}, {first name})today." gives "Hi today.").
**AUDIT 132, 1316m (HA-3909):** after a typed colon a missing detail starts a piece, so the label and its space stay and
the comma goes ("Your address: {street}, Salt Lake City" with no street gives "Your address: Salt Lake City"; where
nothing follows the comma, the space goes too); a comma
between two details is a list separator and goes with whichever is missing ("Call {agent name}, {brokerage}, at
801-555-0123." with no name gives "Call West Co., at 801-555-0123."). A greeting keeps its comma ("Hi {first name}, your
home" gives "Hi, your home"), and so does "Visit {street}, Salt Lake City", which no rule can tell from a greeting.
**AUDIT 132, 1450 (HA-3934):** the list rule does not apply when all that stands between the start of the piece and the
missing detail is a greeting: "Hi {first name}, {street} is ready." with the street only gives "Hi, 12 Main St. is ready.",
not "Hi 12 Main St. is ready.". A piece starts at the start of the text, after an end mark, after a typed colon, or after an
opening quote or bracket. The greetings, in any ASCII letter case, are one list kept beside the rule in each port: Hi, Hello,
Hey, Dear, Good morning, Good afternoon, Good evening, Thanks, Thank you, Congratulations, Congrats, Welcome, Welcome back.
A word that only starts like one ("Hiking") is not a greeting, and neither is "Welcome to" ("Welcome to {street},
{first name}!" with no street gives "Welcome to Jo!"). A piece
the drop emptied between two runs of "." "!" "?" goes with its end, so no printed run joins two typed runs
("Wow!{zip}!Really." gives "Wow!Really."), the sentence's last end included ("Wow!{zip}." gives "Wow!"). **AUDIT 132,
1316l:** every step reads a present fill as its value's own characters. A value ending in "." "!" or "?" with that one
mark typed against it prints one mark ("Visit {street}." with "12 Main St." gives "Visit 12 Main St."; "St.?" and
"St..." stay). A sentence that keeps a word keeps its own end when the pieces inside a pair go ("Hi ({zip}.
{street}!) Next." with neither gives "Hi! Next."), unless an end mark already stands just before it. What opens is
decided by the matched pairs, so a straight quote opens as a curly one does ('"{street}, {zip}."' with the zip only
gives '"84121."'). A pair
it left holding only spaces and punctuation goes ("Your home ({zip}) is ready." gives "Your home is ready."), and so does
a sentence inside a pair ("(First. {zip}. Last.)" gives "(First. Last.)"), while a typed "()" with no fill in it prints.
A straight quote, or a curly ’, between two letters is an apostrophe, never a quote. Nothing is ever re-cased, and a sentence no drop
touched prints byte for byte (a typed "Hello !" stays "Hello !"), save the one doubled mark a value's own end would make. `vectors/fill.json` states the rule in full, and
`tests/12-drop-rule.test.ts` checks its properties over 20,000 generated cases (seed 1349), the same cases the Python
reference's `prop` mode checks, with the two ports' outputs hashed to the same SHA-256. The ports read their runtimes'
Unicode tables, which differ where one knows a newer Unicode; `tests/13-unicode-tables.test.ts` requires that no code
point a font accepts is among them (AUDIT 132 HA-3853), so the font gate keeps the printed words equal.

**Fitting.** Sizes step down 0.5 pt from `maxPt` to `minPt`, with greedy line breaks. Width is the sum of advance widths
with no kerning (ReportLab doesn't kern). `fitText` never throws on words: a glyph the font lacks is
`{ fits: false, reason: "cannot_print" }`. `vectors/fit.json` states it in full; its expectations were computed by an
independent Python reference.

**The final fallback (HA-3758, KA 1300).** At render nothing refuses a card for its words. `printedWords` gives what a
slot prints for one home:
1. words `checkWords` refuses (a drifted rule) print the default;
2. a fill whose value can't print in the slot's font, or holds a word wider than the slot at `minPt`, is dropped as if
   missing, and the fill rule re-reads the sentence;
3. words that are empty after the fills (a field that is only a token), that hold lender words after the fills (HA-3772:
   `NM{first name}` with the first name "LS"), or that fit at no size print the entry's default for the mailing's kind
   **with every fill missing**, which the validator proves is not empty and fits.

The legal words differ: cleared words print nothing (`text: ""`, `pt: null`); there is no lender-words step; and their
fallback is `LEGAL_DEFAULT` filled with the same agent's values (so the name and licence stay), or with every fill missing
if even that does not fit (the validator proves that one fits).

The answer carries Report-Engine's render fact (`words: "as_sent" | "default_used"`), why the default was used, and the
fills dropped. `vectors/final.json` states it in full, with the audit's probes (a 48-W street, `東京`, `{street}` alone)
for every entry.

## USPS clear zones (tokens v2, KA 1494, Kelly 2026-12-19)

The post office reads the bottom of the message side. Two rules, both **data in tokens v2** and both read from each entry's
own tokens, so every later design inherits them:

1. **The barcode strip.** The bottom 0.625 in (45 pt), from 4.75 in (342 pt) in from the right edge: `x >= 306, y >= 387` on the
   648 x 432 pt trim. It is wider than Stannp's address box (which stays listed). `tokens.v2.json`'s `noArtZones.back` holds it, and
   no message-side layer of an entry drawn with tokens v2 may touch it (the validator, test (6) and `tests/14-usps-zones.test.ts`).
   v1's divider ran into it, so A@2-D@2 have a divider that ends at y 381.
2. **No state or ZIP lower than 2.75 in from the bottom** (y 234). `tokens.zipRule.belowY` is that line. The check is **per slot,
   from its own rect, never per design**: a message-side text slot (note, legal) whose rect reaches y > 234 refuses `{zip}`, a typed
   5-digit ZIP (a run of exactly five ASCII digits: "84121", "84121-1234", "UT 84121"), and a ZIP that a missing fill would make
   ("8412{first name}1" with no first name), with `zip_low`. It is a words check at save, like the length check, and **never holds
   a send**: `printedWords` prints the entry's default for refused words, as it does for every refusal. The front's headline is
   never refused for it. The default words hold no ZIP, so no default changes.

**Nothing published was edited.** `tokens.v1.json`, A@1-D@1 and their lock lines are byte for byte what v0.1.0 published. The two
tokens files live side by side: `validateEntry`, `layoutPoints`, `checkWords` and `printedWords` read the file the entry names
(`tokensFor(entry.cardTokens)`), so A@1-D@1 are drawn, worded and checked exactly as before, and an approval pinned to one still
resolves and prints. A@1-D@1 are on `retired.v1.json`, so the picker offers A@2-D@2 (same four designs; a divider shortened to keep
the USPS area clear). `loadCatalogue().tokens` is the latest tokens file; `tokenSets` holds them all, by number.

## Your own design: upload zones (v0.6.0, RE-36 U-11 PD-11, KA 1547/1564)

An agent may send a card they designed themselves: one file per side. `uploadZones()` (`catalogue/upload-zones.v1.json`) is
what Rello's upload screen draws over the file and what Report-Engine prints over it. Rects are on the trim, as everywhere here.

- **What a file must be** (`accept`, OD-1/2/3): a PDF of one page, a PNG or a JPEG (read from the bytes, never the name), at the
  bleed size 9.24 x 6.24 in (`page` 665.28 x 449.28 pt) within 1 % of its aspect, at least 200 ppi there (1848 x 1248 px, the
  catalogue's own `photoSlot.minEffectivePpi`), 300 best (2772 x 1872 px), not encrypted, 20 MB at most.
- **The postal zones** (`back.cover`): tokens v3's `noArtZones.back`, rect for rect (Stannp's address and indicia box, the USPS
  barcode strip). Each is painted `knockOutColour` (white) with the bleed beyond its trim edges; the preview labels each
  "Covered by postal rules". The front has none.
- **The legal strip** (`back.legal`, OD-6): A@2's legal rect, x 24, y 328, w 253, h 86: below the ZIP line (`zipRule.belowY` 234),
  clear of both postal zones, inside the safe area. The sender's legal line is drawn in it inset 3 pt on every side, 7 pt down to
  the 6 pt floor, lines 1.3 x pt apart; only a white panel the size of the drawn lines (plus the inset) covers the art, labelled
  "Legal line". At 6 pt the inset strip holds 10 lines (`holdsLines`).
- **It holds the measured worst case.** An uploaded card's sentence is the agent's (`agent_legal_line`): Rello's mailed-card sender
  is always an agent, and an agent sender cannot be co-branded, so the 12-line co-brand sentence never prints on one. The agent's
  worst sentence (every free field at 80 of U+2030 ending in the widest kept letter, the licence at 40 of its widest character, a
  ZIP pair at every break) takes 8 lines at 6 pt in Report-Engine's own fit (`tests/fixtures/pd11/worst-agent-legal.json`), and the
  metrics bound is 8 too. The legal words' own limit (`LEGAL_MAX_CHARS`' worst case) takes 10. `uploadZonesProblems` checks all of it,
  and `loadCatalogue()` runs it.
- Published as tokens and fonts are: its own line in `published.lock.json`; a change is `upload-zones.v2.json`.
- **The rules hold v1 to its own values** (AUDIT 171 P1, KA 1564). `uploadZonesProblems(file, tokens, fonts, designs)` first holds the
  file to the strict v1 shape (`upload_shape`: every key present and of its type, every number finite, counts and pixels whole, no
  other key), so no rule ever compares a missing number. Then the v1 values, not arithmetic: the knock-out `#FFFFFF`, no zone on the
  front, a PDF of one page, the kinds PDF, PNG, JPEG, 20 MB, 1 % of aspect, 300 ppi best, the legal words `#000000`, and the minimum
  ppi the one `photoSlot.minEffectivePpi` of the entries drawn with the zones' tokens (the tokens hold no ppi), the pixel sizes
  cross-checked to it, and on its own the best ppi never below the minimum (AUDIT 171 P2), whatever the catalogue's minimum. A file
  of any other `uploadZonesVersion` is refused (`upload_version`), never checked as v1.

## Catalogue v2 (tokens v3, fonts v2, entry schema 2: RE-36 U-10, KA 1494 2026-12-20)

Kelly approved six designs, each with a picture side and a message side, "once the back is aligned with what the USPS
requires". They are entries **E Ridgeline** (the lead for home values), **F Daylight**, **G Almanac**, **H Keystone**, **I Open
Door** (a just-listed card) and **J Hello** (an introduction), all `cardTokens: 3`. Every one keeps the USPS rules above (each
message-side layer clear of Stannp's box *and* the barcode strip; no `{zip}` or typed ZIP in a slot reaching below y 234), puts
the legal words and the Equal Housing mark bottom left of the message side, and has its own default words for every editable line.

**Nothing published changed.** tokens v1/v2, fonts v1, A@1-D@2 and their lock lines are v0.2.0's byte for byte;
`tests/15-catalogue-v2.test.ts` loads v0.2.0's own built `dist/` from the tag and proves every A-D layout and printed words
equal, and the A-D vectors unchanged. `loadCatalogue().fonts` is now the latest fonts file (v2, a superset); `fontSets` holds
them all, by number, and each entry is read with the fonts file its tokens name.

**Entry schema 2** (`tokens.entrySchema: 2`; A-D stay on schema 1, which is unchanged) adds:

| Layer | What |
|---|---|
| `label` | Fixed words of the design ("Est. value", "01"): one line at its `pt`, not editable, sanitised, no lender words, contrast checked. |
| `text` with `slot: "words"` and a `field` | An editable line beyond the headline and note (a kicker, a point, a call to action). Its defaults are in `defaults.farm[field]` and `defaults.sphere[field]`; it is checked, filled and printed exactly as the note is (`checkWords`, `printedWords` take any field; `wordFields(entry)` lists them). |
| `data` | A figure from the card request (see the table below), sized as words are. `blur: true` is a visual treatment of the real figure, never a stand-in. |
| `image` | A picture from the request (headshot, logo, listing photo): `fit`, `shape` (rect or circle), an optional `ring`. |
| `chart` | Bars from the request (`salesByMonth`): `bars`, `gap`, `colour`, `highlight` (the last bar), `radius`. |
| `frame`, `stroke` | Rules, boxes, an arch, a dashed arrow (`segments` of lines or cubic curves, optional `dash` and `head`). |

A text line may set `case: "upper"` (capitals from `tokens.type.upperMap`, data so every port sets the same letters: `ß`, `µ`
and `ÿ` print as typed), `tracking` (1/1000 em: CSS `letter-spacing`, ReportLab `charSpace`), `align` and `valign`. A photo may
have a `clip` (rounded, all corners or the top two) and `mono`. A fill, label, frame, stroke or words line may say `onlyWith: <slot>`:
it prints only when that slot does ("Offered at" never prints over no price). `rectOf(layer)` gives what a layer covers (a
stroke's box with its arrowhead, a picture with its ring), and every rule reads it.

**Data slots are optional (KA 1494 rulings 2, 3).** `layoutPoints(entry, colourSet, { data: { <slot>: true|false } })` leaves out
each `data`, `image` or `chart` layer whose slot is not `true`, and each layer whose `onlyWith` names one. The rest of the card
prints and nothing moves: no gate, no invented figure, never a held card. A figure that fits its slot at no size is unusable data:
its slot counts as absent (`false`), so its layer and every layer `onlyWith` it are left out the same way (Ridgeline's street
kicker and its rule, for a 48-character street: `vectors/fit.json` shows which figures fit). Without `data` (the designer's preview with sample figures) every layer is drawn.

<!-- slot-table:begin (generated by scripts/emit-canonical.ts from catalogue/designs.json: run npm run emit) -->
| Slot | Designs (sides) that print it | Fed by the farm-mailer request today (`app/templates/farm_mailers.py` @ 4234584) |
|---|---|---|
| `homeStreet` | E front, H front | `homes[i].address.line1` |
| `homePlace` | H front | `homes[i].address.city`, `.state`, `.zip` (a front slot only: it carries the ZIP) |
| `homeValue` | H front | no field yet: left out |
| `lastSale` | H front | no field yet: left out |
| `taxBill` | H front | `homes[i].taxFact.amount`, `.year` |
| `agentEmail` | E back, F back, G back, H back, I back, J front, J back | no field yet (`AgentSender` has name, licenseNumber, brokerage, brokerageLicense, phone): left out |
| `listingStreet` | I front | no field yet: left out |
| `listingPlace` | I front | no field yet: left out |
| `listingFacts` | I front, I back | no field yet: left out |
| `listingPrice` | I front | no field yet: left out |
| `agentPortrait` | E back, F front, F back, G back, H back, I back, J front, J back | no field yet (`AgentSender` has name, licenseNumber, brokerage, brokerageLicense, phone): left out (with every layer `onlyWith` it, J's arrow to it too) |
| `agentLogo` | E front, E back, F front, F back, G front, G back, H front, H back, I front, I back, J front, J back | no field yet (`AgentSender` has name, licenseNumber, brokerage, brokerageLicense, phone): left out (with every layer `onlyWith` it, I's logo tile too) |
| `listingPhoto1` | I front | no field yet: left out |
| `listingPhoto2` | I front | no field yet: left out |
| `salesByMonth` | H front | no field yet: left out |
<!-- slot-table:end -->

The missing contracts are filed in `RELLO TO BE BUILT/APP REBUILDS/REPORT-ENGINE/DISCOVERED/DISCOVERED-RE-CATALOGUE-V2-DATA-SLOTS-HAVE-NO-REQUEST-FIELD-YET-261220.md`.
The request's `design` carries only `headline` and `note`, so every other words field prints its default until it carries the
rest (Rello's Words step).

### E@2-J@2: the legal block holds what A@2's holds (v0.4.0, AUDIT 162 P3 HA-4193/4196, KA 1524)

A valid request always prints a complete card, and an E-J legal block holds whatever A@2's holds: the same worst-case words at
6 pt, licence and NMLS included. A@2's legal box is 86 pt at line height 1.3, 11 lines at 6 pt; E@1-J@1's held 9 (65 pt) or 10
(75 pt) at 1.2, so a full co-brand (officer, company, partner and partner company at their limits) did not fit and a long agent
lost the licence. E@2-J@2 are E@1-J@1 with the legal box grown **down** into the free bottom-left space (outside the address box
and the USPS strip, inside the safe inset) to 11 lines at 6 pt (`maxLines` 11):

| | legal box | photo credit |
|---|---|---|
| E@2, F@2, J@2 | y 327 h 80 (was 332 h 65) | y 408 h 15 (was 399), to the inset |
| G@2, H@2 | y 322 h 85 (was 322 h 75) | the same |
| I@2 | y 328 h 79.5 (was 332 h 65) | the same |

Only I needed room above: its band and the QR tile in it ended at y 330, so the band group (band, QR tile and code, CTA lead and
CTA) moves up 2 pt; the signature above it keeps 1 pt. The Equal Housing mark (16 pt square, at x 30) moves down with the legal
block so it still lines up with the last legal line: its bottom is the legal box's bottom. On E@2-H@2 and J@2 its top is y 391
and its bottom y 407; on I@2 its top is y 391.5 and its bottom y 407.5 (on E@1-J@1: top 381, bottom 397). Nothing else moves.
E@1-J@1 are published and stay so (an approval pinned to one still resolves and prints); they are on `retired.v1.json`, as
A@1-D@1 went when A@2-D@2 replaced them, so the picker offers E@2-J@2. `tests/19-audit162-legal-capacity.test.ts` holds the
auditor's texts (`tests/fixtures/audit162/legal-texts.json`) to every E@2-J@2 box by Report-Engine's last step for words never
cut. The texts are what Report-Engine builds for the auditor's AUDIT 162 requests, each with its request, its sentence (complete,
or without the licence), its lines at 6 pt and the Report-Engine commit they were read at: `regen-legal-texts.py` beside the
fixture writes it (`--check` compares) from the requests in `tests/fixtures/audit162/requests/`. Those are the auditor's own
files, copied byte for byte from the auditor's evidence folder (`ChatGPT Project Folders/Audits/home-insight/work/
audit162-phase3-evidence/`, linked from the report's lines 9, 15 and 33). The fixture's provenance gives each file's sha256 and
source, and tests/19 checks both. E-license's other three licences are derived from E-license.json with only the licence number
changed, and labelled so. At Report-Engine 8ad013b these files give the earlier fixture byte for byte. E-license takes 10 lines with its
licence and 9 without in a plain wrap; E-overflow takes 10 either way. On E@1 (9) Report-Engine 8ad013b printed E-license
without the licence. Since Report-Engine #62 fix 7 (AUDIT 164 HA-4255), the complete sentence is tried filled to the line ends
before any shorter one, so E-license prints with each of the auditor's four licences, and E-overflow prints complete.

### E@3-J@3: the legal block holds the worst case from the metrics (v0.5.0, AUDIT 164 HA-4235/4256, KA 1547)

An E-J legal block holds whatever any valid request makes it print. Report-Engine #62 (fix 7) found the worst case by sweeping,
not by naming a letter. Every free field is 79 of the widest character the field rules print (U+2030, 7.827 pt at 6 pt) plus the
widest letter they keep (U+0152, 6.708 pt), and both NMLS are 10 eights: a 2,853.612 pt co-brand sentence, 12 lines at 6 pt
filled to the line ends. The bound holds with the ZIP rule too. Each line but the last advances more than the measure less the
widest character, less what the ZIP rule takes back at its break: at most 17.805 pt, the worst over every ZIP form in pairs and
triples through the real fill. A costly break in a free field never adds a line, because its own characters take more width than
it costs (net -14.706 pt). So only the two NMLS count: (L - 1)(253 - 7.827) < 2,853.612 + 2 x 17.805 gives L = 12. Twelve lines
at line height 1.2 need 86.4 pt; E@2-J@2 hold 11. E@3-J@3 are E@2-J@2 with the legal box 87 pt tall
(`maxLines` 12) and its bottom where it was. The photo credit under it already sits on the safe inset, so the room comes from above:

| | legal box @2 | legal box @3 | the room |
|---|---|---|---|
| E | y 327 h 80 | y 320 h 87 | the band group (band, QR tile and code, CTA lead, CTA and its arrow) up 7 pt: band y 215-319, 5.25 pt under the points |
| F | y 327 h 80 | y 320 h 87 | free space under the logo (it ends at y 316); the foot panel the legal words sit on starts 3 pt higher (y 319, its bottom unchanged) |
| G | y 322 h 85 | y 320 h 87 | free space under the logo (it ends at y 314) |
| H | y 322 h 85 | y 320 h 87 | the QR group (QR tile and code, CTA lead, CTA and its arrow) and the signature up 2 pt; the note box 2 pt shorter (82 to 80 pt: at every size it may print, it holds the lines it held, so every note prints as before) |
| I | y 328 h 79.5 | y 320.5 h 87 | the band group (band, QR tile and code, CTA lead, CTA and its arrow) and the signature up 7.5 pt (band y 230.5-320.5, signature 202.5-229.5: nothing prints over anything else); the note box 90 to 82.5 pt (KA 1547). Its floor is 8.5 pt, and 6 lines at 8.5 pt need 79.05 pt, so every note that printed on I@2 prints complete; one that took 6 lines at 9-9.5 pt prints at 8.5 pt |
| J | y 327 h 80 | y 320 h 87 | free space under the agent's logo (it ends at y 300) |

Nothing enters the address box, the USPS strip or the safe inset (each entry validates), and nothing else moves. The Equal Housing
mark stays where it was, lined up with the last legal line. On E@3-H@3 and J@3 its top is y 391 and its bottom y 407; on I@3 its
top is y 391.5 and its bottom y 407.5. E@2-J@2 stay published (a pin to one still resolves and prints) and are added to
`retired.v1.json`, so the picker offers the @3s.
`tests/20-audit164-legal-12-lines.test.ts` pins each box at 12 lines at 6 pt and recomputes the bound from the catalogue's own
advances. Its inputs are `tests/fixtures/audit164/worst-legal.json`: Report-Engine's worst sentence, the auditor's Etight, and
the swept letter, break cost, net and bound, with the Report-Engine commit they were read at. `regen-worst-legal.py` beside it
writes the file (`--check` compares).

## Versioning: published entries are immutable

1. **A published `(id, version)` never changes and is never removed.** Nor does a published tokens or fonts file
   (`catalogue/tokens.v<n>.json`, `catalogue/fonts.v<n>.json`, H-2665): each has its line in the lock's `files`, the
   sha256 of its canonical JSON. A change to a token or a font metric is a new version file, and the entries drawn with
   it are new entry versions naming it (`cardTokens`).
   - A change is a new entry with the next version.
   - **Retiring** a version (taking it out of the picker) adds its `id@version` to `catalogue/retired.v1.json` (4a,
     KA 14:45Z). Retirement lives outside the hashed entry, so the entry's sha256, and every approval pinned to it, is
     unchanged, and Report-Engine still draws it. The list only grows: `scripts/lock-history.ts` refuses a name dropped
     since any `v*` tag, and every name must be an entry of the catalogue (`loadCatalogue` checks that too). It is not in
     the lock's `files`, because it must be able to grow. `isSelectable(entry)` is the picker's answer.
   - `published.lock.json` enforces this. Test (2) fails if an entry or file differs from its lock line or a line has
     no entry or file. It also fails if a lock line at any `v*` tag was changed or dropped since, and so does the
     pre-push hook (`scripts/lock-history.ts`: every `v*` tag's lock, latest first; a shallow clone or an unreadable
     tag lock is refused).
2. **An approved mailing pins `{designId, designVersion, entrySha256}`.** Every card of that approval is drawn from
   exactly that entry.
3. **Package version:** a release that adds entries or versions is a minor bump. A breaking API change is a major bump.
   Each release tag is `vX.Y.Z` and matches `package.json`.

## Releasing: receiver before caller, every time

1. Merge the PR (main is PR-only). Tag `vX.Y.Z` on the merge commit and push the tag. The pre-push hook's tag-dist-gate
   refuses a stale `dist/`.
2. **Report-Engine vendors the tag and deploys** (the re-vendor steps below). Wait for its deploy to be live.
3. **Rello bumps its pin** to `github:rello-platform/postcard-designs#vX.Y.Z`. Then run
   `npx rello-scripts check-lockfile-ssh --fix`. The lockfile must say `git+https`.

Rello can then offer only versions Report-Engine already holds, and Report-Engine never drops one. If the order is broken,
Report-Engine answers `422 design_unknown` to the proof, before anything is approved (spec §4.1 rule 4).

### Re-vendoring into Report-Engine

This is the same pattern as `app/brand/brand.meta.json`, which comes from `@rello-platform/slugs` through
`scripts/vendor_platform_brand.py`. The vendoring script itself lands in U-3.

1. Fetch the tag: `git fetch --tags` in a clone of this repo, then `git rev-parse vX.Y.Z^{commit}` for the tag commit.
2. Copy these files byte for byte from the tag into Report-Engine's vendored folder:
   `catalogue/tokens.v1.json`, `catalogue/tokens.v2.json`, `catalogue/tokens.v3.json`, `catalogue/designs.json`, `catalogue/fonts.v1.json`,
   `catalogue/fonts.v2.json`, `catalogue/retired.v1.json`, `catalogue/upload-zones.v1.json` (v0.6.0 on), fonts v2's `fonts/ttf/*.ttf` (the faces the print registers),
   `published.lock.json` and
   `vectors/*.json` (fill, sanitize, fit, final).
3. Write the manifest: `{ tag, tagCommit, files: { <path>: <sha256> } }`.
4. Report-Engine's freshness test re-hashes the vendored files against the manifest. It also checks that each TTF it pins
   has the `sourceSha256` in `fonts.v1.json`, and each fonts v2 TTF its `ttfSha256`, so the preview's woff2 and the print's TTF are the same font.
5. Run Report-Engine's port tests against the vectors (fill, sanitise and fold, checkWords, fit, final, and each
   entry's and each `files` line's sha256 by `json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False)`),
   then deploy. A port reads each entry with the tokens file its `cardTokens` names, and asserts that no message-side layer
   touches that file's `noArtZones` when it draws.

## Fonts

Each face is the exact file Report-Engine pins (`app/templates/base.py` @ `ba93a25ab`), checked by sha256 before
conversion. `scripts/build-fonts.py` turns each into woff2. It is reproducible: two runs give the same bytes. It needs
`fonttools` and `brotli`, and only a maintainer runs it, when a font changes.

| Face | Source (pinned commit) | Source sha256 |
|---|---|---|
| DM Serif Display Regular | `google/fonts@e634b72c…/ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf` | `8cc36435…5ab616` |
| Public Sans Regular | `uswds/public-sans@e40fcf56…/fonts/ttf/PublicSans-Regular.ttf` | `b577e9bc…d88379` |
| Public Sans Bold | `uswds/public-sans@e40fcf56…/fonts/ttf/PublicSans-Bold.ttf` | `bddd96a0…b863a6` |

Full URLs and hashes are in `catalogue/fonts.v1.json`. The licences, SIL Open Font License 1.1, are
`fonts/OFL-DMSerifDisplay.txt` (from `google/fonts@e634b72c…/ofl/dmserifdisplay/OFL.txt`) and `fonts/OFL-PublicSans.md`
(Report-Engine's `app/fonts/licenses/PublicSans-LICENSE.md`).

## Working on it

```sh
npm ci && npm run hooks   # npm ci does NOT wire the hooks (no prepare, as in every rello-platform package: a
                           # prepare would make each consumer's github: install fetch the devDependencies first);
                           # `npm run hooks` sets core.hooksPath to the tracked .husky and fails loudly if it can't
npm test               # tsc of the tests, vitest (the spec's tests 1-9 and more), and the packed-tarball consumer test
npm run lint
npm run emit           # after editing any JSON: re-emit canonically, regenerate src/generated/data.ts,
                       # and publish (add the lock line of) any new entry; refuses if a published entry changed
```

- **Adding a design or a version:** append the entry to `catalogue/designs.json`, run `npm run emit`, then `npm test`.
- **The pre-push hook** runs tsc, the compile, a check that `dist/` matches it, eslint, `npm test` and the lock history.
  It never takes `--no-verify`.
- **No GitHub Actions workflow** exists here and none may be added.
- **Test data is synthetic only:** "Testfirst" and "Sample Ridge Dr", never a real person, photographer or customer.

## Licence

The code and data are UNLICENSED (see `LICENSE`). The fonts are under the SIL Open Font License 1.1 (see `fonts/`).
