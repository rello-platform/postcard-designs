// AUDIT 120 P4 (HOLD @ 8428bfa; KA 1349 rulings): the drop rule, narrowed until the class can't happen.
//   HA-3780: an emptied "()" or a quoted "." printed; HA-3781: removing a whole sentence re-cased or stripped the next one;
//   HA-3782: re-casing µ gave an unprintable Μ, so the whole field fell back.
// Rulings: (1) no re-casing of anything the agent typed (a phrase may carry its replacement text: the default's casing lives
// in data); (2) a drop removes only its own span, plus at most one adjoining space, and never touches another sentence;
// (3) a bracket or quote pair a drop left holding only spaces and punctuation goes with it, in the drop's own sentence; a
// sentence end is recognised after closing quotes or brackets; a typed "()" prints; (4) a generated property test in both
// ports: this file and ref_port.py's `prop` mode run the same generator from the same seed, and their outputs hash the same.
// The property run: SEED 1349, 2,500 generated texts x the 8 subsets of their 3 fills = 20,000 cases.
import { describe, expect, it } from "vitest";
import { fillWords, loadCatalogue, printedWords, sanitize, sha256Hex } from "../src/index.js";
import type { DesignEntry, Fill, FillKey, FillValues, Tokens } from "../src/types.js";

const byId = (id: string): DesignEntry => loadCatalogue().designs.find((d) => d.id === id && d.version === 1)!;
const isP = (ch: string) => /^\p{P}$/u.test(ch);
const IDS = ["A", "B", "C", "D"];

describe("AUDIT 120 P4: the auditor's rows print clean on A-D, and their controls print as typed", () => {
  const rows: Array<[string, "headline" | "note" | "legal", string, FillValues, string]> = [
    ["HA-3780 legal: no '()'", "legal", "Jane Smith (License #{number}). Equal Housing Opportunity.", {}, "Jane Smith. Equal Housing Opportunity."],
    ["HA-3780 headline: no '()'", "headline", "Your home ({zip}) is ready.", {}, "Your home is ready."],
    ["HA-3780 note: no quoted '.'", "note", "Hi. \u201c{first name}.\u201d Call me.", {}, "Hi. Call me."],
    ["HA-3781: the next sentence keeps its casing", "legal", "License #{number}. eXp Realty.", {}, "eXp Realty."],
    ["HA-3781: the typed '!' stays", "legal", "Hi. License #{number}. ! Bye.", {}, "Hi. ! Bye."],
    ["HA-3782: \u00b5 stays \u00b5 and prints", "legal", "{agent name}, \u00b5 test", {}, "\u00b5 test"],
    ["control: the same pair with a number", "legal", "Jane Smith (License #{number}). Equal Housing Opportunity.", { licenseNumber: "123" }, "Jane Smith (License #123). Equal Housing Opportunity."],
    ["control: the same pair with a zip", "headline", "Your home ({zip}) is ready.", { zip: "84121" }, "Your home (84121) is ready."],
    ["control: the same quote with a first name", "note", "Hi. \u201c{first name}.\u201d Call me.", { firstName: "Testfirst" }, "Hi. \u201cTestfirst.\u201d Call me."],
    ["control: the next sentence with a number", "legal", "License #{number}. eXp Realty.", { licenseNumber: "123" }, "License #123. eXp Realty."],
    ["control: a typed '()' with no fill in it prints as typed", "note", "Call me () today, {first name}.", {}, "Call me () today."],
    ["AUDIT 132 HA-3881: a value's period and the typed one print once", "note", "Visit {street}, {zip}.", { street: "12 Main St." }, "Visit 12 Main St."],
    ["AUDIT 132 HA-3881 control: a typed '?' after it stays", "headline", "Do you live at {street}?", { street: "12 Main St." }, "Do you live at 12 Main St.?"],
    ["AUDIT 132 HA-3881: a brokerage ending 'Inc.' and an agent 'Jr.'", "legal", "{agent name}, real estate agent with {brokerage}. License #{number}.", { agentName: "Jo Reed Jr.", brokerage: "Summit Realty Inc.", licenseNumber: "123" }, "Jo Reed Jr., real estate agent with Summit Realty Inc. License #123."],
    ["AUDIT 132 HA-3882: the sentence keeps its own end", "note", "Hi ({zip}. {street}!) Next.", {}, "Hi! Next."],
    ["AUDIT 132 HA-3882: a mark with words after it is no sentence end", "note", "Say (now! friend) ({zip}. {zip}.)", {}, "Say (now! friend)."],
    ["AUDIT 132 HA-3882: an earlier pair that goes takes its mark, so the sentence keeps its end", "note", "Hi (\u201c{first name}!\u201d ({zip}.))", {}, "Hi."],
    ["AUDIT 132 HA-3882: an end mark before a closing quote counts, so no second end", "note", "Hi (\u201cGo!\u201d {zip}.)", {}, "Hi (\u201cGo!\u201d)"],
    ["AUDIT 132 HA-3883: a straight quote opens", "note", '"{street}, {zip}."', { zip: "84121" }, '"84121."'],
  ];
  for (const [name, field, text, values, want] of rows) {
    it(name, () => {
      for (const id of IDS) {
        for (const kind of ["farm", "sphere"] as const) {
          const p = printedWords(byId(id), kind, field, text, values);
          expect([p.text, p.words, p.why], `${id} ${kind}`).toEqual([want, "as_sent", null]);
        }
      }
    });
  }

  it("an emptied quote that held the sentence's end keeps the end; nested emptied pairs go; a typed '()' with nothing dropped stays", () => {
    expect(fillWords("Hi \u201c{first name}.\u201d Call me.", {})).toBe("Hi. Call me.");
    expect(fillWords("Your home (\u201c{zip}\u201d) is ready.", {})).toBe("Your home is ready.");
    expect(fillWords("Call me () today.", { firstName: "Testfirst" })).toBe("Call me () today.");
    expect(fillWords('Say "{first name}" today.', {})).toBe("Say today.");
    expect(fillWords("It's '{first name}' today, it's {zip}.", {})).toBe("It's today, it's.");
  });

  it("controls: a pair that still holds a word stays; a straight quote before a letter is an apostrophe, never a closing quote", () => {
    expect(fillWords("Your home (at {zip}) is ready.", {})).toBe("Your home (at) is ready.");
    expect(fillWords("Visit '{street}'s page.", {})).toBe("Visit ''s page.");
    expect(fillWords("Visit '{street}' today.", {})).toBe("Visit today.");
  });

  it("a phrase's replacement is the default's own casing, used only where the sentence starts with the phrase", () => {
    expect(fillWords("{agent name}, real estate agent.", {}, "legal")).toBe("Real estate agent.");
    expect(fillWords("Call {agent name}, real estate agent.", {}, "legal")).toBe("Call, real estate agent.");
  });

  it("the locked tokens: phrases are {text} or {text, replace}, none holds . ! ? or starts or ends with a space; the pairs' closers are distinct", () => {
    const w = loadCatalogue().tokens.words;
    for (const f of [...w.fills, ...w.legalFills]) {
      for (const p of f.phrases ?? []) {
        expect(Object.keys(p).sort(), f.key).toEqual(p.replace === undefined ? ["text"] : ["replace", "text"]);
        expect(p.text.includes(f.token) && !/[.!?]/.test(p.text) && p.text.trim() === p.text, p.text).toBe(true);
        if (p.replace !== undefined) expect(/[{}]/.test(p.replace), p.replace).toBe(false);
      }
    }
    const closers = w.dropPairs.map(([, c]) => c);
    expect(new Set(closers).size).toBe(closers.length);
  });
});

// ---- AUDIT 120 P5 (KA 1349's ruling on §7, 1316g): a . ! ? inside a bracket or quote pair that opened in the same
// sentence and closes later does not end the sentence; only a boundary at pair depth 0 does. A pair that never closes (a
// stray "(", an apostrophe) suppresses nothing. The bytes below are the Python reference's (ref_port.py), the same here.
describe("AUDIT 120 P5: a sentence ends only at pair depth 0; an unmatched opener suppresses nothing", () => {
  const NOTE = { firstName: "\u00e9lan", street: "1482 E Sample Ridge Dr", zip: "84121" };
  const rows: Array<[string, string, FillValues, string]> = [
    // a4-1358's exploration, seed 3 (masks 0 and 4 printed '"Lic. "' at f6b926c: the quote's '.' cut the sentence in two)
    ["seed 3, no fills", 'what\'s... [eXp Hi] "Lic. {first name}", "{street}"s... "eXp"!?', {}, 'what\'s... [eXp Hi] "Lic.", ""s... "eXp"!?'],
    ["seed 3, the zip only", 'what\'s... [eXp Hi] "Lic. {first name}", "{street}"s... "eXp"!?', { zip: "84121" }, 'what\'s... [eXp Hi] "Lic.", ""s... "eXp"!?'],
    ["seed 3, all fills (control: as typed)", 'what\'s... [eXp Hi] "Lic. {first name}", "{street}"s... "eXp"!?', NOTE, 'what\'s... [eXp Hi] "Lic. \u00e9lan", "1482 E Sample Ridge Dr"s... "eXp"!?'],
    // seed 2026
    ["seed 2026, no fills", 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. {street}", (\u2014) "?"s? (iPhone) eXp "Realty"...', {}, 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St.", (\u2014) "?"s? (iPhone) eXp "Realty"...'],
    ["seed 2026, first name and zip", 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. {street}", (\u2014) "?"s? (iPhone) eXp "Realty"...', { firstName: "\u00e9lan", zip: "84121" }, 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St.", (\u2014) "?"s? (iPhone) eXp "Realty"...'],
    ["seed 2026, all fills (control: as typed)", 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. {street}", (\u2014) "?"s? (iPhone) eXp "Realty"...', NOTE, 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. 1482 E Sample Ridge Dr", (\u2014) "?"s? (iPhone) eXp "Realty"...'],
    // the KA's row: the quote's '.' is inside the pair; the name drops with the one space before it; "Lic." is typed and stays
    ["the KA's row, no name", '"Lic. {first name}" today.', {}, '"Lic." today.'],
    ["the KA's row with a name (control: as typed)", '"Lic. {first name}" today.', { firstName: "Testfirst" }, '"Lic. Testfirst" today.'],
    ["a bracket: its '.' is inside the pair", "(Call. {first name}) Bye.", {}, "(Call.) Bye."],
    ["a bracket with a name (control)", "(Call. {first name}) Bye.", { firstName: "Testfirst" }, "(Call. Testfirst) Bye."],
    // unmatched openers suppress nothing: the sentence after them still ends where it ends, and drops whole
    ["a stray '(' never closes: the next sentence still drops whole", "Hi (there. {first name}.", {}, "Hi (there."],
    ["a quote at the start that never closes suppresses nothing", "'Tis done. {first name}.", {}, "'Tis done."],
    ["an apostrophe suppresses nothing", "It's done. {first name}.", {}, "It's done."],
    ["the same with a name (control)", "Hi (there. {first name}.", { firstName: "Testfirst" }, "Hi (there. Testfirst."],
    // depth 0 after the closer: the sentence end after a closing quote still ends it (AUDIT 120 P4's row)
    ["a closing quote after the end still ends the sentence", "Hi \u201c{first name}.\u201d Call me.", {}, "Hi. Call me."],
  ];
  for (const [name, text, values, want] of rows) it(name, () => expect(fillWords(text, values)).toBe(want));

  it("printedWords prints the KA's row the same on A-D (farm and sphere)", () => {
    for (const id of IDS) {
      for (const kind of ["farm", "sphere"] as const) {
        const p = printedWords(byId(id), kind, "note", '"Lic. {first name}" today.', {});
        expect([p.text, p.words, p.why], `${id} ${kind}`).toEqual(['"Lic." today.', "as_sent", null]);
      }
    }
  });
});

// ---- AUDIT 120 P5 final review (HOLD @ b2230c1; KA 1349's rulings, 1316h): typed text is never lost or glued.
//   HA-3830: a phrase that starts or ends with a letter or digit matches only at a word boundary on that side; bare tokens
//   still fill inside words. HA-3831: drops that touch are one span, which takes one adjoining space only when it has no
//   letter, digit or fill on either side. HA-3832: one boundary function cuts sentences, cuts the pieces inside a pair and
//   tells the tidy where a piece starts. Q3: a straight quote between two letters is never a quote; a piece inside a pair
//   that a drop left only punctuation goes with its separator, so "First. {zip}. Last." keeps its typed shape.
describe("AUDIT 120 P5 final review: the auditor's rows, each with its control (both ports print these bytes)", () => {
  const LEGAL = { agentName: "Jane Smith", brokerage: "West Realty", licenseNumber: "123" };
  const NOTE = { firstName: "Jane", street: "1482 E Sample Ridge Dr", zip: "84121" };
  const rows: Array<[string, "note" | "legal", string, FillValues, string]> = [
    // HA-3830
    ["HA-3830: 'with' inside Beckwith is not the phrase", "legal", "Jane Beckwith {brokerage}.", {}, "Jane Beckwith."],
    ["HA-3830 control: with a brokerage", "legal", "Jane Beckwith {brokerage}.", LEGAL, "Jane Beckwith West Realty."],
    ["HA-3830: the standalone phrase still drops whole", "legal", "Jane Smith with {brokerage}.", {}, "Jane Smith."],
    ["HA-3830 control: the standalone phrase filled", "legal", "Jane Smith with {brokerage}.", LEGAL, "Jane Smith with West Realty."],
    ["HA-3830: 'License' inside SubLicense is not the phrase", "legal", "SubLicense #{number}.", {}, "SubLicense #."],
    ["HA-3830 control: SubLicense filled", "legal", "SubLicense #{number}.", LEGAL, "SubLicense #123."],
    ["HA-3830: a phrase ending in a letter needs a boundary after it", "legal", "{agent name}, real estate agents.", {}, "real estate agents."],
    ["HA-3830 control: the plural with a name", "legal", "{agent name}, real estate agents.", LEGAL, "Jane Smith, real estate agents."],
    ["HA-3830 control: the phrase itself still takes its replacement", "legal", "{agent name}, real estate agent.", {}, "Real estate agent."],
    ["HA-3830: a bare token still fills inside a word", "note", "Lot{zip}B is ready.", NOTE, "Lot84121B is ready."],
    // HA-3831
    ["HA-3831: neither adjacent fill", "note", "Hi {first name}{zip} today.", {}, "Hi today."],
    ["HA-3831: the first name only", "note", "Hi {first name}{zip} today.", { firstName: "Jane" }, "Hi Jane today."],
    ["HA-3831: the zip only", "note", "Hi {first name}{zip} today.", { zip: "84121" }, "Hi 84121 today."],
    ["HA-3831 control: both, as typed", "note", "Hi {first name}{zip} today.", NOTE, "Hi Jane84121 today."],
    ["HA-3831: three adjacent, the street only", "note", "Hi {first name}{zip}{street} today.", { street: "1482 E Sample Ridge Dr" }, "Hi 1482 E Sample Ridge Dr today."],
    ["HA-3831: three adjacent, none", "note", "Hi {first name}{zip}{street} today.", {}, "Hi today."],
    ["HA-3831: letters on both sides keep their place", "note", "A{zip}B.", {}, "AB."],
    ["HA-3831: a drop at each end", "note", "{first name} here {zip}", {}, "here"],
    ["HA-3831: a letter after a drop keeps its space", "note", "Hello {first name}\u00e9.", {}, "Hello \u00e9."],
    ["HA-3831: a ', ' a drop took stays when a letter touches the span", "note", "Hi, {first name}s home.", {}, "Hi, s home."],
    ["HA-3831: a ', ' a drop took stays when a fill touches the span", "note", "Hi, {first name}{zip} today.", { zip: "84121" }, "Hi, 84121 today."],
    ["HA-3831: the ', ' goes with both drops (no glue)", "note", "Hi, {first name}{zip} today.", {}, "Hi today."],
    ["HA-3831: a ', ' inside a span of drops stays for the word after it", "note", "Hi {first name}{zip}, {zip}B2 now.", { firstName: "Jane" }, "Hi Jane, B2 now."],
    ["HA-3831: a ', ' between two typed '!' stays (never '!!')", "note", "{zip}!, {first name}!, ok.", {}, "!, !, ok."],
    // HA-3832
    ["HA-3832: the abbreviation keeps its space inside a pair", "note", "Meet (Dr. {first name} Smith).", {}, "Meet (Dr. Smith)."],
    ["HA-3832 control: with a name", "note", "Meet (Dr. {first name} Smith).", NOTE, "Meet (Dr. Jane Smith)."],
    ["HA-3832: a glued abbreviation is no sentence end either", "note", "Meet Dr.{first name} Smith.", {}, "Meet Dr. Smith."],
    ["HA-3832: a piece start inside a pair takes the comma that served the drop", "note", "Meet (Dr. {first name}, Smith).", {}, "Meet (Dr. Smith)."],
    ["HA-3832 accepted control: the KA's row", "note", '"Lic. {first name}" today.', {}, '"Lic." today.'],
    // Q3
    ["Q3: First.. Last. keeps its typed shape (one line)", "note", "Hi. (First. {zip}. Last.) Bye.", {}, "Hi. (First. Last.) Bye."],
    ["Q3: First.. Last. keeps its typed shape (a blank line, collapsed)", "note", "Hi. (First.\n\n{zip}. Last.) Bye.", {}, "Hi. (First. Last.) Bye."],
    ["Q3 control: the zip present", "note", "Hi. (First. {zip}. Last.) Bye.", NOTE, "Hi. (First. 84121. Last.) Bye."],
    ["Q3: two straight quotes around sentences", "note", "Hi. 'Tis fine. {zip}. Owners' choice.", {}, "Hi. 'Tis fine. Owners' choice."],
    ["Q3: curly quotes around sentences", "note", "\u2018Tis fine. {zip}. It\u2019s yours.", {}, "\u2018Tis fine. It\u2019s yours."],
    ["Q3: the sentence's end is not doubled after a piece end", "note", "(Lic. {zip}.)", {}, "(Lic.)"],
    ["Q3: a mid-word apostrophe pairs with nothing (the phrase starts a sentence)", "legal", "Jane's card. {agent name}, real estate agent. Bob's.", {}, "Jane's card. Real estate agent. Bob's."],
    ["Q3: a mid-word apostrophe pairs with nothing (a drop at a sentence start)", "note", "It's {zip}. Bob's.", {}, "It's. Bob's."],
    ["Q3 accepted control: a quoted sentence keeps its own end", "note", "Say \u201cOne. Two {zip}.\u201d Next.", {}, "Say \u201cOne. Two.\u201d Next."],
    ["Q3 accepted control: an unmatched opener", "note", "Hi (first. {zip}. Last.", {}, "Hi (first. Last."],
    ["Q3 accepted control: an apostrophe", "note", "It's fine. {zip}. Next.", {}, "It's fine. Next."],
  ];
  for (const [name, field, text, values, want] of rows) it(name, () => expect(fillWords(text, values, field)).toBe(want));

  it("printedWords prints the three findings' rows the same on A-D (farm and sphere)", () => {
    const cases: Array<["note" | "legal", string, string]> = [
      ["legal", "Jane Beckwith {brokerage}.", "Jane Beckwith."],
      ["note", "Hi {first name}{zip} today.", "Hi today."],
      ["note", "Meet (Dr. {first name} Smith).", "Meet (Dr. Smith)."],
    ];
    for (const [field, text, want] of cases) {
      for (const id of IDS) {
        for (const kind of ["farm", "sphere"] as const) {
          const p = printedWords(byId(id), kind, field, text, {});
          expect([p.text, p.words, p.why], `${id} ${kind} ${text}`).toEqual([want, "as_sent", null]);
        }
      }
    }
  });
});

describe("AUDIT 132 (1316j): HA-3851 no printed run joins two typed runs, HA-3852 a removed pair takes its commas, 1316j the curly apostrophe", () => {
  const S = "1482 E Sample Ridge Dr";
  const rows: Array<[string, string, FillValues, string]> = [
    // HA-3851: a piece the drop emptied between two runs of . ! ? goes whole, its end included
    ["HA-3851: 'Wow!{zip}!Really.', no zip", "Wow!{zip}!Really.", {}, "Wow!Really."],
    ["HA-3851: the fill in a pair, 'Wow!({zip})!Really.', no zip", "Wow!({zip})!Really.", {}, "Wow!Really."],
    ["HA-3851: mixed marks, no end after the last word, 'Hi!{zip}?Really', no zip", "Hi!{zip}?Really", {}, "Hi!Really"],
    ["HA-3851: two emptied pieces in a row, 'Hi!{zip}?{first name}!Really.', neither", "Hi!{zip}?{first name}!Really.", {}, "Hi!Really."],
    ["HA-3851 (seed 1376): taking the space before a drop joins no runs either, 'Hi!, {zip} {first name}!, today.', neither", "Hi!, {zip} {first name}!, today.", {}, "Hi!, today."],
    ["HA-3851 control (seed 1376): the same with both, as typed", "Hi!, {zip} {first name}!, today.", { zip: "84121", firstName: "Testfirst" }, "Hi!, 84121 Testfirst!, today."],
    ["HA-3851 control: with a zip, as typed", "Wow!{zip}!Really.", { zip: "84121" }, "Wow!84121!Really."],
    ["HA-3851 (KA 1387): the sentence's own end goes with the emptied piece: 'Wow!{zip}.', no zip", "Wow!{zip}.", {}, "Wow!"],
    ["HA-3851 (KA 1387): and before the next sentence: 'Wow!{zip}. Next.', no zip", "Wow!{zip}. Next.", {}, "Wow! Next."],
    ["HA-3851 (KA 1387): and before a space: 'Wow!{zip}! Really.', no zip", "Wow!{zip}! Really.", {}, "Wow! Really."],
    ["HA-3851 (KA 1387): control: the value present, as typed: 'Wow!{zip}.'", "Wow!{zip}.", { zip: "84121" }, "Wow!84121."],
    ["HA-3851 (KA 1387): the fill in a pair, at the end: 'Wow!({zip}).', no zip", "Wow!({zip}).", {}, "Wow!"],
    ["HA-3851 (KA 1387): the fill in a pair, before the next sentence: 'Wow!({zip}). Next.', no zip", "Wow!({zip}). Next.", {}, "Wow! Next."],
    ["HA-3851 (KA 1387): the fill in a pair, before a space: 'Wow!({zip})! Really.', no zip", "Wow!({zip})! Really.", {}, "Wow! Really."],
    ["HA-3851 (KA 1387): the pair holds the sentence's end: 'Wow!({zip}.) Next.', no zip", "Wow!({zip}.) Next.", {}, "Wow! Next."],
    ["HA-3851 (KA 1387): other marks: 'Hi?{zip}!', no zip", "Hi?{zip}!", {}, "Hi?"],
    ["HA-3851 (KA 1387): other marks: 'Really?{zip}... Next.', no zip", "Really?{zip}... Next.", {}, "Really? Next."],
    ["HA-3851 (KA 1387): other marks: 'Wait...{zip}?! Go.', no zip", "Wait...{zip}?! Go.", {}, "Wait... Go."],
    ["HA-3851 (KA 1387): taking the space before, at the end: 'Hi!, {zip} {first name}!', neither", "Hi!, {zip} {first name}!", {}, "Hi!"],
    ["HA-3851 (KA 1387): taking the space before, before the next sentence: 'Hi!, {zip} {first name}! Bye.', neither", "Hi!, {zip} {first name}! Bye.", {}, "Hi! Bye."],
    ["HA-3851 (KA 1387): control: words before the drop keep the end: 'Hi {first name}.', no first name", "Hi {first name}.", {}, "Hi."],
    ["HA-3851 (KA 1387): control: runs typed whole stay beside a drop: 'Hi... What?! {zip}.', no zip", "Hi... What?! {zip}.", {}, "Hi... What?!"],
    ["HA-3851 (KA 1387): control: typed 'First.. Last.' stays as typed", "First.. Last.", {}, "First.. Last."],
    ["HA-3851 (KA 1387): control: a ')' between the runs, none touches another: '(Wow!){zip}.', no zip", "(Wow!){zip}.", {}, "(Wow!)."],
    ["HA-3851 (KA 1387): control: a closing quote between the runs: '\u201cWow!\u201d{zip}.', no zip", "\u201cWow!\u201d{zip}.", {}, "\u201cWow!\u201d."],
    ["HA-3851 (KA 1387): a closing quote after the joined runs: '\u201cWow!{zip}.\u201d Next.', no zip", "\u201cWow!{zip}.\u201d Next.", {}, "\u201cWow!\u201d Next."],
    // HA-3852: punctuation inside a removed pair goes with the pair; at most one ', ' comes back, between surviving words
    ["HA-3852: 'Hi ({zip}, {first name})today.', neither", "Hi ({zip}, {first name})today.", {}, "Hi today."],
    ["HA-3852: the same with a space after the pair (unchanged)", "Hi ({zip}, {first name}) today.", {}, "Hi today."],
    ["HA-3852: 'Hi ({zip}, {first name}){street}.', the street only", "Hi ({zip}, {first name}){street}.", { street: "Main" }, "Hi Main."],
    ["HA-3852: 'Hi, {zip}, {first name}today.', neither: one comma, not two", "Hi, {zip}, {first name}today.", {}, "Hi, today."],
    ["HA-3852: a comma inside a removed pair never comes back, even with no space before the pair: 'Hi!({zip}, {first name})!Bye.', neither", "Hi!({zip}, {first name})!Bye.", {}, "Hi!Bye."],
    ["HA-3852: a comma between two dropped fills is no separator, 'today {street}, {street}{zip}', the zip only", "today {street}, {street}{zip}", { zip: "84121" }, "today 84121"],
    ["HA-3852 control: a comma between two surviving fills comes back", "{street}{zip}, {first name}{street}", { street: S }, `${S}, ${S}`],
    ["HA-3852 control: the pair with both, as typed", "Hi ({zip}, {first name})today.", { zip: "84121", firstName: "Testfirst" }, "Hi (84121, Testfirst)today."],
    ["HA-3852 control: the pair with the zip only keeps its zip", "Hi ({zip}, {first name})today.", { zip: "84121" }, "Hi (84121)today."],
    ["HA-3852 control (direct comma, unchanged): 'Hi, {zip}today.'", "Hi, {zip}today.", {}, "Hi, today."],
    ["HA-3852 control (direct comma, unchanged): 'Hi!, {zip}! Bye.'", "Hi!, {zip}! Bye.", {}, "Hi!, ! Bye."],
    ["HA-3852 control (direct comma after a closer): '(Hi), {zip}today.'", "(Hi), {zip}today.", {}, "(Hi), today."],
    // 1316j: a curly \u2019 between two letters is an apostrophe, exactly as the straight one
    ["1316j: the auditor's row, '\u2018O\u2019Neil. {zip}.\u2019 Next.', no zip", "\u2018O\u2019Neil. {zip}.\u2019 Next.", {}, "\u2018O\u2019Neil.\u2019 Next."],
    ["1316j control: the same with a straight apostrophe prints the same shape", "\u2018O'Neil. {zip}.\u2019 Next.", {}, "\u2018O'Neil.\u2019 Next."],
    ["1316j control: with a zip, as typed", "\u2018O\u2019Neil. {zip}.\u2019 Next.", { zip: "84121" }, "\u2018O\u2019Neil. 84121.\u2019 Next."],
    ["1316j: 'O\u2019Neil {zip}.', no zip", "O\u2019Neil {zip}.", {}, "O\u2019Neil."],
    ["1316j: '\u2018Hi O\u2019Neil\u2019 today.' prints as typed", "\u2018Hi O\u2019Neil\u2019 today.", {}, "\u2018Hi O\u2019Neil\u2019 today."],
    ["1316j: the real \u2018\u2026\u2019 pair is still matched: '\u2018Hi O\u2019Neil {zip}\u2019 today.', no zip", "\u2018Hi O\u2019Neil {zip}\u2019 today.", {}, "\u2018Hi O\u2019Neil\u2019 today."],
    ["1316j: a real pair a drop emptied still goes: '\u2018{zip}\u2019 O\u2019Neil.', no zip", "\u2018{zip}\u2019 O\u2019Neil.", {}, "O\u2019Neil."],
  ];
  for (const [name, text, values, want] of rows) it(name, () => expect(fillWords(text, values)).toBe(want));
  it("HA-3851 (KA 1387): the legal words, an abbreviation's point is a run too: 'Lic.{number}!', no number", () => expect(fillWords("Lic.{number}!", {}, "legal")).toBe("Lic."));

  it("the b-term checker refuses each auditor output and passes each ruled one (the instrument, on known hits and controls)", () => {
    // the whole text, no exception (KA 1387): a joined run is refused wherever it prints, the sentence's own end included
    expect(bTermBad("Hi!{zip}?Really", "Hi!?Really")).toBe(true);
    expect(bTermBad("Wow!{zip}!Really.", "Wow!!Really.")).toBe(true);
    expect(bTermBad("First. {zip}. Last.", "First.. Last.")).toBe(true);
    expect(bTermBad("Hi!{zip}!Really!", "Hi!!Really")).toBe(true);
    expect(bTermBad("Wow!{zip}.", "Wow!.")).toBe(true);
    expect(bTermBad("Wow!{zip}! Really.", "Wow!! Really.")).toBe(true);
    expect(bTermBad("Wow!{zip}!\u2019", "Wow!!\u2019")).toBe(true);
    expect(bTermBad("Lic.{number}!", "Lic.!")).toBe(true);
    expect(bTermBad("Wow!{zip}.", "Wow!")).toBe(false);
    expect(bTermBad("Hi!{zip}?Really", "Hi!Really")).toBe(false);
    expect(bTermBad("Hi... {zip}.", "Hi...")).toBe(false);
    expect(bTermBad("Lic.{number}!", "Lic.")).toBe(false);
  });
});

describe("AUDIT 132 phase 3 (1316m): HA-3909 an address or contact line with a missing detail reads correctly", () => {
  const Z = { zip: "84121" };
  const BR = { brokerage: "West Co." };
  const AG = { agentName: "Jo Reed" };
  const ADDRESS = "Your address: {street}, Salt Lake City, UT {zip}.";
  const rows: Array<[string, "note" | "legal", string, FillValues, string]> = [
    // ruling a: a typed colon before a missing detail starts a piece: the label and its space stay, the comma goes
    ["the auditor's address line, no street", "note", ADDRESS, Z, "Your address: Salt Lake City, UT 84121."],
    ["control: the same with the street, as typed", "note", ADDRESS, { ...Z, street: "12 Main St." }, "Your address: 12 Main St., Salt Lake City, UT 84121."],
    ["control: the auditor's unlabelled line, no street", "note", "{street}, Salt Lake City, UT {zip}.", Z, "Salt Lake City, UT 84121."],
    ["the auditor's contact line, no agent name", "legal", "Contact: {agent name}, {brokerage}. Call (801) 555-0123.", BR, "Contact: West Co. Call (801) 555-0123."],
    ["ruling a: two missing details apart, after a label", "note", "Your address: {street} {zip}, Salt Lake City.", {}, "Your address: Salt Lake City."],
    ["ruling a: a label typed with no space keeps the typed space after the comma", "note", "Address:{street}, Salt Lake City.", {}, "Address: Salt Lake City."],
    ["ruling a: a semicolon goes as the comma does", "note", "Home: {street}; {zip}.", Z, "Home: 84121."],
    // (the seeds) nothing after the comma: the label's space goes with it, so no space is left at an end or a closer
    ["ruling a: nothing follows the comma", "note", "Lot {zip}: {first name},", Z, "Lot 84121:"],
    ["ruling a: only a closing bracket follows", "note", "(Home: {street},) ok.", {}, "(Home:) ok."],
    ["ruling a: two labels, both details missing, at the end", "note", "{zip}s {street}: {first name}:", {}, "s:"],
    ["ruling a: typed with no space after the comma", "note", "Home: {street},Salt Lake.", {}, "Home: Salt Lake."],
    ["ruling a: an opening quote follows the comma", "note", "Home: {street}, \u201cthe ridge\u201d.", {}, "Home: \u201cthe ridge\u201d."],
    // (the seeds) a straight quote can open what follows without being matched
    ["ruling a: a straight-quoted word follows", "note", "{zip}: {first name}, \"page\"s.", Z, "84121: \"page\"s."],
    ["ruling a: a lone straight quote and marks follow", "note", "Home: {street}, '\u201c\u201d's.", {}, "Home: '\u201c\u201d's."],
    ["ruling a: typed with no space before the straight quote", "note", "Home: {street},\"ridge\" side.", {}, "Home: \"ridge\" side."],
    ["ruling a: a second missing detail ends the line", "note", "Home: {street}, {zip}.", {}, "Home:."],
    ["ruling a: a typed space, then a closing bracket", "note", "(Home: {street}, ) ok.", {}, "(Home:) ok."],
    ["ruling a: a closing straight quote follows the comma", "note", "\"Home: {street},\" he said.", {}, "\"Home:\" he said."],
    // ruling b: a comma between two details is a list separator and goes with whichever is missing
    ["ruling b: the first of two missing", "legal", "Call {agent name}, {brokerage}, at 801-555-0123.", BR, "Call West Co., at 801-555-0123."],
    ["ruling b: the second missing", "legal", "Call {agent name}, {brokerage}, at 801-555-0123.", AG, "Call Jo Reed, at 801-555-0123."],
    ["ruling b: the second missing, after a label", "legal", "Contact: {agent name}, {brokerage}.", AG, "Contact: Jo Reed."],
    ["ruling b: mid-sentence, the street of street and zip", "note", "Visit {street}, {zip}.", Z, "Visit 84121."],
    ["ruling b: typed with no space, the first missing", "legal", "Call {agent name},{brokerage} now.", BR, "Call West Co. now."],
    ["ruling b: typed with no space, the second missing", "legal", "Contact: {agent name},{brokerage}.", AG, "Contact: Jo Reed."],
    ["ruling b control: both present, as typed", "legal", "Call {agent name}, {brokerage}, at 801-555-0123.", { ...AG, ...BR }, "Call Jo Reed, West Co., at 801-555-0123."],
    ["ruling b control: a word after the comma is no detail", "note", "Welcome, {first name}, to your page.", {}, "Welcome, to your page."],
    // ruling c: unchanged
    ["ruling c: a greeting keeps its comma", "note", "Hi {first name}, your home has a page.", {}, "Hi, your home has a page."],
    ["ruling c: can't be told apart from the greeting (HA-3910)", "note", "Visit {street}, Salt Lake City, UT {zip}.", Z, "Visit, Salt Lake City, UT 84121."],
    ["control: the comma goes only with a printed detail after it", "legal", "Call {agent name}, {brokerage}, at 801-555-0123.", {}, "Call, at 801-555-0123."],
    ["control: a comma against a word is no list separator (HA-3831)", "note", "Ask{first name}, {zip}.", Z, "Ask, 84121."],
    ["control: a semicolon mid-sentence is not the list comma", "note", "Ring {first name}; {zip} now.", Z, "Ring; 84121 now."],
    ["control: typed with no space, a comma with no detail before it stays", "note", "Yes,{zip} indeed.", {}, "Yes, indeed."],
    ["control: typed with no space, a comma a word still needs stays", "note", "Unit {zip},{street}north.", Z, "Unit 84121,north."],
  ];
  for (const [name, field, text, values, want] of rows) it(name, () => expect(fillWords(text, values, field)).toBe(want));
  it("printedWords prints the auditor's lines the same on A-D (farm and sphere)", () => {
    for (const id of IDS) for (const kind of ["farm", "sphere"] as const) {
      expect(printedWords(byId(id), kind, "note", ADDRESS, Z)).toMatchObject({ text: "Your address: Salt Lake City, UT 84121.", words: "as_sent" });
      expect(printedWords(byId(id), kind, "legal", "Contact: {agent name}, {brokerage}.", BR)).toMatchObject({ text: "Contact: West Co.", words: "as_sent" });
    }
  });
});

describe("AUDIT 132 phase 4 (1450): HA-3934 a greeting keeps its comma when the list partner after it prints", () => {
  const STREET = { street: "12 Main St." };
  const ZIP = { zip: "84121" };
  /** The ruling's list, typed here on its own: the tests never read src/words.ts's. */
  const GREETINGS = ["Hi", "Hello", "Hey", "Dear", "Good morning", "Good afternoon", "Good evening", "Thanks", "Thank you", "Congratulations", "Congrats", "Welcome", "Welcome back"];
  const LINES = [
    { tail: "is ready.", key: "street", val: "12 Main St." },
    { tail: "home prices are up.", key: "zip", val: "84121" },
  ] as const;

  it("every greeting, with a street and with a zip next: no name keeps the comma; a name prints as typed (13 x 2 x 2)", () => {
    for (const g of GREETINGS) {
      for (const { tail, key, val } of LINES) {
        const text = `${g} {first name}, {${key}} ${tail}`;
        expect(fillWords(text, { [key]: val }), `${g} ${key}: no name`).toBe(`${g}, ${val} ${tail}`);
        expect(fillWords(text, { [key]: val, firstName: "Jo" }), `${g} ${key}: a name`).toBe(`${g} Jo, ${val} ${tail}`);
      }
    }
  });

  it("the auditor's two lines print the ruled text on A-D, farm and sphere", () => {
    for (const id of IDS) for (const kind of ["farm", "sphere"] as const) {
      for (const [text, values, want] of [
        ["Hi {first name}, {street} is ready.", STREET, "Hi, 12 Main St. is ready."],
        ["Hello {first name}, {zip} home prices are up.", ZIP, "Hello, 84121 home prices are up."],
      ] as const) {
        const p = printedWords(byId(id), kind, "note", text, values);
        expect([p.text, p.words, p.why], `${id} ${kind}`).toEqual([want, "as_sent", null]);
      }
    }
  });

  const rows: Array<[string, string, FillValues, string]> = [
    ["any letter case: HI", "HI {first name}, {street} is ready.", STREET, "HI, 12 Main St. is ready."],
    ["any letter case: hello", "hello {first name}, {zip} home prices are up.", ZIP, "hello, 84121 home prices are up."],
    ["any letter case: gOOD mOrNiNg", "gOOD mOrNiNg {first name}, {street} is ready.", STREET, "gOOD mOrNiNg, 12 Main St. is ready."],
    ["typed with no space after the comma, the typed spacing stays", "Hi {first name},{street} is ready.", STREET, "Hi,12 Main St. is ready."],
    ["a piece after an end mark", "Wow! Hi {first name}, {street} is ready.", STREET, "Wow! Hi, 12 Main St. is ready."],
    ["a piece after a typed colon", "Note: Hi {first name}, {street} is ready.", STREET, "Note: Hi, 12 Main St. is ready."],
    ["a piece after a typed colon, no space", "Note:Hi {first name}, {street} is ready.", STREET, "Note:Hi, 12 Main St. is ready."],
    ["a piece after an opening bracket", "(Hi {first name}, {street} is ready.)", STREET, "(Hi, 12 Main St. is ready.)"],
    ["a piece after an opening quote", "\u201cHi {first name}, {street} is ready.\u201d", STREET, "\u201cHi, 12 Main St. is ready.\u201d"],
    ["a piece after an end mark inside a bracket", "(Wow! Hi {first name}, {zip} home prices are up.)", ZIP, "(Wow! Hi, 84121 home prices are up.)"],
    ["the second of two sentences", "Hello there. Hello {first name}, {street} is ready.", STREET, "Hello there. Hello, 12 Main St. is ready."],
    ["a time after the street", "Hi {first name}, {street} is open at 3:30.", STREET, "Hi, 12 Main St. is open at 3:30."],
    ["a typed word after the comma needed no list rule", "Hi {first name}, your home at {street} has a page.", STREET, "Hi, your home at 12 Main St. has a page."],
    // controls: not a greeting alone, so the list rule (HA-3909 b) still takes the comma
    ["control: a word that only starts like a greeting", "Hiking {first name}, {street} is ready.", STREET, "Hiking 12 Main St. is ready."],
    ["control: a word that only ends like a greeting", "Chi {first name}, {street} is ready.", STREET, "Chi 12 Main St. is ready."],
    ["control: a greeting after another word", "Say Hi {first name}, {street} is ready.", STREET, "Say Hi 12 Main St. is ready."],
    ["control: a greeting and another word", "Hi there {first name}, {street} is ready.", STREET, "Hi there 12 Main St. is ready."],
    ["control: Welcome to is not a greeting alone", "Welcome to {street}, {first name}!", { firstName: "Jo" }, "Welcome to Jo!"],
    ["control: the label rule is unchanged (HA-3909 a)", "Your address: {street}, Salt Lake City, UT {zip}.", ZIP, "Your address: Salt Lake City, UT 84121."],
    ["control: a typed greeting before a label is still a label", "Hi: {first name}, {street} is ready.", STREET, "Hi: 12 Main St. is ready."],
  ];
  for (const [name, text, values, want] of rows) it(name, () => expect(fillWords(text, values)).toBe(want));

  it("the legal-words lists are unchanged: a contact line and a call line", () => {
    expect(fillWords("Contact: {agent name}, {brokerage}.", { brokerage: "West Co." }, "legal")).toBe("Contact: West Co.");
    expect(fillWords("Call {agent name}, {brokerage}, at 801-555-0123.", { brokerage: "West Co." }, "legal")).toBe("Call West Co., at 801-555-0123.");
  });
});

// ---- Ruling 4: the generated property test. The generator, its PRNG (mulberry32) and the case order are ref_port.py's.
const SEED = 1349;
const TEXTS = 2500;
/** `python3 -I ref_port.py <repo> prop` (a4-1358; re-pinned a4-1360, a4-1372 for AUDIT 120 P5's final review, then a4-1316j, a4-1316k and a4-1316l for AUDIT 132): the Python port's 20,000 outputs, joined by "\n", hashed. */
const OUTPUTS_SHA256 = "9edc004ea0e2a1f22e27bf430e65cce922105f78b9e923abc9cd988a03b7bf8d";
/** The same run's coverage, so neither port's run is vacuous (texts that typed an empty pair; cases a pair emptied, etc.). */
const COVERAGE = {
  cases: 20000, changed: 13767, sentence_removed: 1910, typed_empty_pair: 1149, pair_emptied: 6070,
  f_adjacent: 534, f_glued: 929, f_abbr_pair: 937, f_tail: 914, f_apostrophe: 1397, f_pieces: 760, f_term_glued: 484, f_term_end: 109, f_pair_comma: 504,
  f_value_end: 1469, f_val_dot: 617, f_val_inc: 484, f_val_st: 475, f_val_jr: 483, f_val_bang: 598, f_val_q: 457, f_val_legal: 583, f_val_headline: 542, f_two_pieces: 510, f_quote_fill: 794,
};

const G_WORDS = ["Hi", "hi", "call", "eXp", "Realty", "\u00b5", "\u00e9lan", "\u00df", "iPhone", "home", "page", "Lic.", "St.", "what's", "O'Neil", "x-ray", "today", "agent"];
const G_STRAY = ["!", "?", ".", "...", "\u2014", "&", ";"];
const G_EMPTY = ["()", "\u201c\u201d", "[]"];
const G_TERMS = [".", "!", "?", "...", "!?"];
const G_PAIRS: Array<[string, string]> = [["(", ")"], ["[", "]"], ["\u201c", "\u201d"], ["\u2018", "\u2019"], ["\u00ab", "\u00bb"], ['"', '"'], ["'", "'"]];
const G_GLUE = ["", "", ",", "!", ":"];
const G_START: [FillKey, string, string] = ["agentName", "{agent name}, real estate agent", "Real estate agent"];
const G_LEGAL_PH: Array<[FillKey, string]> = [["brokerage", "with {brokerage}"], ["licenseNumber", "License #{number}"]];
// AUDIT 120 P5 final review (Q2, 1316h): the families the auditor's targeted rows held and the generator never made.
const G_GLUED = ["A", "Hi", "s", "\u00e9", "B2", "x"];
const G_ABBR = ["Dr.", "Lic.", "St.", "Mr."];
const G_NAMES = ["Smith", "Lee", "\u00e9lan"];
const G_TAIL_WITH = ["Beckwith", "Kenwith"];
const G_TAIL_LIC = ["SubLicense", "NoLicense"];
const G_APOS = ["what's", "O'Neil", "Owners'", "'Tis", "It\u2019s", "\u2018Tis", "rock'n'roll", "y'all", "O\u2019Neil"];
// AUDIT 132 (1316l): the values a home or an agent really has, ending in . ! ?, "Inc.", "St.", "Jr.": one set per text.
const G_VALUES: Record<"legal" | "note", Array<Partial<Record<FillKey, string>>>> = {
  legal: [
    { agentName: "Jane Smith", brokerage: "eXp Realty", licenseNumber: "123" },
    { agentName: "Jo Reed Jr.", brokerage: "Summit Realty Inc.", licenseNumber: "123" },
    { agentName: "Ask Jo!", brokerage: "Who Realty?", licenseNumber: "No. 5." },
    { agentName: "Lee J.", brokerage: "Sample St.", licenseNumber: "9!" },
  ],
  note: [
    { firstName: "\u00e9lan", street: "1482 E Sample Ridge Dr", zip: "84121" },
    { firstName: "J.", street: "12 Main St.", zip: "84121" },
    { firstName: "Jo!", street: "Sample Rd?", zip: "84121" },
    { firstName: "Jr.", street: "9 Oak Inc.", zip: "84121" },
  ],
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

type Unit = { u: "t"; s: string } | { u: "k"; key: FillKey; token: string } | { u: "p"; key: FillKey; text: string; replace: string | null };
const T = (s: string): Unit => ({ u: "t", s });
const K = (f: Fill): Unit => ({ u: "k", key: f.key, token: f.token });

type GenField = "legal" | "note" | "headline";
function genText(r: () => number, words: Tokens["words"]): { field: GenField; sents: Unit[][]; vs: number } {
  const field = (["legal", "note", "headline"] as const)[r() % 3]!;
  const legal = field === "legal";
  const fills = legal ? words.legalFills : words.fills;
  const nSent = 1 + (r() % 4);
  const sents: Unit[][] = [];
  for (let si = 0; si < nSent; si++) {
    const last = si === nSent - 1;
    const units: Unit[] = [];
    const nItems = 1 + (r() % 5);
    let wrappedEnd = false;
    for (let ii = 0; ii < nItems; ii++) {
      if (ii > 0) units.push(T(r() % 4 === 0 ? ", " : " "));
      const kind = r() % 16;
      let start = false;
      let it: Unit[];
      if (kind === 0 && legal && ii === 0) {
        it = [{ u: "p", key: G_START[0], text: G_START[1], replace: G_START[2] }];
        start = true;
      } else if (kind === 4 || kind === 5) {
        const f = fills[r() % 3]!;
        const g = G_GLUE[r() % 5]!;
        it = [K(f), ...(g ? [T(g)] : [])];
      } else if (kind === 6) {
        if (legal) {
          const [key, text] = G_LEGAL_PH[r() % 2]!;
          it = [{ u: "p", key, text, replace: null }];
        } else it = [K(fills[r() % 3]!)];
      } else if (kind === 7) it = [T(G_STRAY[r() % 7]!)];
      else if (kind === 8) it = [T(G_EMPTY[r() % 3]!)];
      else if (kind === 10) {
        if (r() % 2 === 0) {
          // two or three fills touching
          const count = 2 + (r() % 2);
          it = [];
          for (let x = 0; x < count; x++) it.push(K(fills[r() % 3]!));
        } else {
          // AUDIT 132 HA-3883: a fill straight after a straight quote, then a comma and a fill or a word, the quote closing
          const q = r() % 2 === 0 ? '"' : "'";
          const f1 = fills[r() % 3]!;
          const second = r() % 2 === 0 ? K(fills[r() % 3]!) : T(G_WORDS[r() % G_WORDS.length]!);
          it = [T(q), K(f1), T(", "), second, T(G_TERMS[r() % 5]! + q)];
        }
      } else if (kind === 11) {
        // a fill touching letters on one side or both
        const g = r() % 3;
        const f = fills[r() % 3]!;
        const lw = G_GLUED[r() % 6]!;
        const rw = G_GLUED[r() % 6]!;
        it = [...(g !== 1 ? [T(lw)] : []), K(f), ...(g !== 0 ? [T(rw)] : [])];
      } else if (kind === 12) {
        // an abbreviation inside a pair, a fill after it
        const [o, c] = G_PAIRS[r() % 7]!;
        const ab = G_ABBR[r() % 4]!;
        const f = fills[r() % 3]!;
        const nm = G_NAMES[r() % 3]!;
        it = [T(o + ab + " "), K(f), T(" " + nm + c)];
      } else if (kind === 13) {
        // a word whose tail is a phrase's first word, or a phrase's last word with more letters after it
        const fk = (key: FillKey) => fills.find((f) => f.key === key)!;
        if (legal) {
          const t = r() % 3;
          if (t === 0) it = [T(G_TAIL_WITH[r() % 2]! + " "), K(fk("brokerage"))];
          else if (t === 1) it = [T(G_TAIL_LIC[r() % 2]! + " #"), K(fk("licenseNumber"))];
          else it = [K(fk("agentName")), T(", real estate agents")];
        } else {
          const wd = G_TAIL_WITH[r() % 2]!;
          const f = fills[r() % 3]!;
          it = [T(wd + " "), K(f)];
        }
      } else if (kind === 9) {
        // AUDIT 132 (HA-3851, HA-3852): a fill between two glued runs of . ! ?, bare or in a pair ("Wow!({zip})!Really"); or a
        // pair of two fills with a comma between them, glued to the word after it ("({zip}, {first name})today")
        if (r() % 2 === 0) {
          const w1 = G_WORDS[r() % G_WORDS.length]!;
          const t1 = G_TERMS[r() % 5]!;
          const f = fills[r() % 3]!;
          const t2 = G_TERMS[r() % 5]!;
          const w2 = G_WORDS[r() % G_WORDS.length]!;
          const [o, c] = G_PAIRS[r() % 7]!;
          const bare = r() % 2 === 0;
          // KA 1387: the second run may end the sentence ("Wow!{zip}! Really.")
          const after = r() % 3 === 0 ? "" : w2;
          it = [T(w1 + t1), ...(bare ? [K(f)] : [T(o), K(f), T(c)]), T(t2 + after)];
        } else {
          const [o, c] = G_PAIRS[r() % 7]!;
          const f1 = fills[r() % 3]!;
          const f2 = fills[r() % 3]!;
          const wd = G_WORDS[r() % G_WORDS.length]!;
          it = [T(o), K(f1), T(", "), K(f2), T(c + wd)];
        }
      } else if (kind === 14) it = [T(G_APOS[r() % 9]!)]; // apostrophes mid-word (straight and curly, 1316j), and straight quotes that may pair across sentences
      else if (kind === 15 && r() % 2 === 0) {
        // AUDIT 132 HA-3882: two or three pieces inside a pair, each only a fill, so every piece can go
        const [o, c] = G_PAIRS[r() % 7]!;
        const f1 = fills[r() % 3]!;
        const t1 = G_TERMS[r() % 5]!;
        const f2 = fills[r() % 3]!;
        const more: Unit[] = r() % 2 === 0 ? [T(G_TERMS[r() % 5]! + " "), K(fills[r() % 3]!)] : [];
        it = [T(o), K(f1), T(t1 + " "), K(f2), ...more, T(G_TERMS[r() % 5]! + c)];
      } else if (kind === 15) {
        // sentences inside a pair (a blank line between them collapses to this): "(First. {zip}. Last.)"
        const [o, c] = G_PAIRS[r() % 7]!;
        const w1 = G_WORDS[r() % G_WORDS.length]!;
        const t1 = G_TERMS[r() % 5]!;
        const f = fills[r() % 3]!;
        const t2 = G_TERMS[r() % 5]!;
        const w2 = G_WORDS[r() % G_WORDS.length]!;
        const t3 = G_TERMS[r() % 5]!;
        it = [T(o + w1 + t1 + " "), K(f), T(t2 + " " + w2 + t3 + c)];
      } else it = [T(G_WORDS[r() % G_WORDS.length]!)];
      let w = r() % 7;
      if (start) w = 6;
      if (w === 0) {
        const [o, c] = G_PAIRS[r() % 7]!;
        it = [T(o), ...it, T(c)];
      } else if (w === 1 && ii === nItems - 1) {
        const [o, c] = G_PAIRS[r() % 7]!;
        const term = G_TERMS[r() % 5]!;
        it = [T(o), ...it, T(term + c)];
        wrappedEnd = true;
      } else if (w === 2) {
        // a pair holding a word and the item: never emptied by a drop
        const [o, c] = G_PAIRS[r() % 7]!;
        const wd = G_WORDS[r() % G_WORDS.length]!;
        it = [T(o), T(wd + " "), ...it, T(c)];
      } else if (w === 3) {
        // a letter right after the closing character (a straight quote there is an apostrophe)
        const [o, c] = G_PAIRS[r() % 7]!;
        it = [T(o), ...it, T(c + "s")];
      }
      units.push(...it);
    }
    if (!wrappedEnd && (!last || r() % 3 !== 0)) units.push(T(G_TERMS[r() % 5]!));
    sents.push(units);
  }
  return { field, sents, vs: r() % 4 };
}

const typed = (u: Unit) => (u.u === "t" ? u.s : u.u === "k" ? u.token : u.text);
/**
 * A unit as printed with these values. A phrase's replacement stands only where its sentence starts (the checker's own cut
 * decides: atStart); elsewhere that phrase is its token's drop. mark: what a dropped fill leaves (b-gap reads it).
 */
function kept(u: Unit, values: Partial<Record<FillKey, string>>, legalFills: Fill[], atStart = true, mark = ""): string {
  if (u.u === "t") return u.s;
  const marked = (x: string | undefined) => (x === undefined ? undefined : x + "\uE000");
  if (u.u === "k") return marked(values[u.key]) ?? mark;
  const token = legalFills.find((f) => f.key === u.key)!.token;
  const v = marked(values[u.key]);
  if (v !== undefined) return u.text.split(token).join(v);
  if (u.replace === null) return mark;
  return atStart ? u.replace : u.text.split(token).join(mark);
}
const isW = (ch: string | undefined) => ch !== undefined && /^[\p{L}\p{N}]$/u.test(ch);
/** The typed words of s (runs that are neither a space nor punctuation) and the gap between each two; a U+0000 marks a drop. */
function wordsGaps(s: string): { ws: string[]; gaps: string[] } {
  const ws: string[] = [];
  const gaps: string[] = [];
  let cur = "";
  let gap = "";
  let seen = false;
  for (const ch of s) {
    if (ch === "\u0000") {
      if (cur === "") gap += ch;
    } else if (ch === " " || isP(ch)) {
      if (cur !== "") {
        ws.push(cur);
        cur = "";
        seen = true;
        gap = "";
      }
      gap += ch;
    } else {
      if (cur === "" && seen) gaps.push(gap);
      cur += ch;
    }
  }
  if (cur !== "") ws.push(cur);
  return { ws, gaps };
}
/** How many runs of U+0000 (dropped fills that touch) a gap holds. */
function dropRuns(gap: string): number {
  let n = 0;
  let prev = "";
  for (const ch of gap) {
    if (ch === "\u0000" && prev !== "\u0000") n += 1;
    prev = ch;
  }
  return n;
}
const termRuns = (s: string): string[] => [...(s.match(/[.!?]+/g) ?? [])];
/**
 * AUDIT 132 HA-3881, the checker's own reading: s holds U+E000 after each value. A value's last . ! or ? with exactly that
 * one mark against it (no longer run) prints once; then the markers go.
 */
const onceEnds = (s: string) => s.replace(/([.!?])\uE000([.!?]+)/g, (m, e: string, run: string) => (run === e ? e : m)).split("\uE000").join("");
/**
 * Q3 (b-term), AUDIT 132 HA-3851 (KA 1387): each run of . ! ? the sentence `o` prints was typed whole in `seg`, or is a
 * value's own, or is a value's end mark with a different typed run against it (HA-3881: "St.?" stays, "St.." never).
 */
function bTermBad(seg: string, o: string, typedRuns = termRuns(seg), values: string[] = []): boolean {
  const ok = new Set(typedRuns);
  for (const v of values) {
    for (const rr of termRuns(v)) ok.add(rr);
    const last = termRuns(v).find((rr) => v.endsWith(rr));
    if (last !== undefined) for (const rr of typedRuns) if (rr !== last.slice(-1)) ok.add(last + rr);
  }
  return termRuns(o).some((rr) => !ok.has(rr));
}

/** Escapes for inside a [...] class, and for a regex outside one. */
const esc = (s: string) => s.replace(/[\\\]^\-[]/g, "\\$&");
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLOSERS = G_PAIRS.map(([, c]) => c);
const OPENS = G_PAIRS.filter(([o, c]) => o !== c).map(([o]) => o);
const SPLIT = new RegExp(`[.!?]+[${CLOSERS.map(esc).join("")}]*(?= |$)`, "gu");
/**
 * AUDIT 120 P5, the checker's own reading of the pairs a sentence end can't be inside (written apart from src/words.ts): for
 * each pair, a character that may close it is matched to the nearest earlier character that may open it and is not matched
 * yet; one that may open and closes nothing is an opening. May close: any closer of a two-character pair, or a straight
 * quote before the end, a space or punctuation. May open: any opener of a two-character pair, or a straight quote at the
 * start, after a space or after a two-character pair's opener. A straight quote that may do both and is followed by
 * something other than a space opens.
 */
function pairSpans(s: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const [o, c] of G_PAIRS) {
    const opens: number[] = [];
    const used = new Set<number>();
    for (let i = 0; i < s.length; i++) {
      // 1316j: a curly \u2019 between two letters is an apostrophe, never the close of a \u2018...\u2019 pair
      const apostrophe = c === "\u2019" && /^\p{L}$/u.test(s[i - 1] ?? "") && /^\p{L}$/u.test(s[i + 1] ?? "");
      let mayClose = s[i] === c && !apostrophe && (o !== c || i + 1 === s.length || s[i + 1] === " " || isP(s[i + 1]!));
      const mayOpen = s[i] === o && (o !== c || i === 0 || s[i - 1] === " " || OPENS.includes(s[i - 1]!));
      // a straight quote that may do both, with something other than a space after it, leans on what follows: it opens
      if (o === c && mayOpen && mayClose && i + 1 < s.length && s[i + 1] !== " ") mayClose = false;
      if (mayClose) {
        let k = opens.length - 1;
        while (k >= 0 && used.has(opens[k]!)) k -= 1;
        const at = k >= 0 ? opens[k] : undefined;
        if (at !== undefined) {
          used.add(at);
          spans.push([at, i]);
          continue;
        }
      }
      if (mayOpen) opens.push(i);
    }
  }
  return spans;
}
function propSplit(s: string): string[] {
  const segs: string[] = [];
  const spans = pairSpans(s);
  let last = 0;
  for (const m of s.matchAll(SPLIT)) {
    const end = m.index + m[0].length;
    if (spans.some(([a, b]) => a < end && end <= b)) continue; // inside a matched pair: not a sentence end
    segs.push(s.slice(last, end));
    last = end;
  }
  if (last < s.length) segs.push(s.slice(last));
  return segs;
}

it("the checker's own cut reads a curly \u2019 between letters as an apostrophe (known hit and control)", () => {
  // no seed need reach this shape, so it is pinned: read as a closer, the \u2019 in O\u2019Neil would end the pair early
  expect(propSplit("\u2018O\u2019Neil. {zip}.\u2019 Next.")).toEqual(["\u2018O\u2019Neil. {zip}.\u2019", " Next."]);
  expect(propSplit("\u2018Hi.\u2019 Next. Last.")).toEqual(["\u2018Hi.\u2019", " Next.", " Last."]);
});
const onlyP = (s: string) => [...s].every((ch) => ch === " " || isP(ch));
const EMPTY_PAIR_RE = new Map(G_PAIRS.filter(([o, c]) => o !== c).map(([o, c]) => [o, new RegExp(`${escRe(o)}([^${esc(o + c)}]*)${escRe(c)}`, "gu")]));
function emptyPairs(s: string): number {
  let n = 0;
  for (const [o, c] of G_PAIRS) {
    if (o !== c) {
      for (const m of s.matchAll(EMPTY_PAIR_RE.get(o)!)) if (onlyP(m[1]!)) n += 1;
    } else {
      const cs = [...s];
      const at = cs.flatMap((ch, i) => (ch === o ? [i] : []));
      for (let k = 0; k + 1 < at.length; k++) {
        const a = at[k]!;
        const b = at[k + 1]!;
        if ((a === 0 || cs[a - 1] === " " || OPENS.includes(cs[a - 1]!)) && (b === cs.length - 1 || cs[b + 1] === " " || isP(cs[b + 1]!)) && onlyP(cs.slice(a + 1, b).join(""))) n += 1;
      }
    }
  }
  return n;
}
function isSubseq(a: string, b: string): boolean {
  const bs = [...b];
  let j = 0;
  for (const ch of a) {
    while (j < bs.length && bs[j] !== ch) j += 1;
    if (j === bs.length) return false;
    j += 1;
  }
  return true;
}
const solid = (s: string) => [...s].filter((ch) => ch !== " " && !isP(ch)).join("");
const CLOSED = `[${CLOSERS.map(esc).join("")}]*`;
/** AUDIT 132 HA-3882: a sentence typed with an end, that still prints a word or a value, prints an end. */
function endLost(seg: string, o: string): boolean {
  return new RegExp(`[.!?]${CLOSED}$`, "u").test(seg) && solid(o) !== "" && !new RegExp(`[.!?]${CLOSED}(?= |$)`, "u").test(o);
}
const straightQuotes = (s: string) => [...s].filter((ch) => ch === '"' || ch === "'").length;
/**
 * A typed space between two words is gone: the gap typed (b, U+0000 where a fill dropped) held more spaces than runs of drops
 * and the printed one (a) holds none. Not where a drop is followed by two straight quotes AND the printed gap lost a quote:
 * the stray one went with the dropped detail's piece, and its space with it. HA-3911: only a removed piece accounts for a lost
 * space, so a gap that still prints every quote it was typed with is checked like any other.
 */
function gapLost(a: string, b: string): boolean {
  const strayQuoteGone = b.split("\u0000").some((after, i) => i > 0 && /^[,;:]* ?["']{2}/u.test(after)) && straightQuotes(a) < straightQuotes(b);
  return !a.includes(" ") && b.split(" ").length - 1 > dropRuns(b) && !strayQuoteGone;
}
/** Every text a missing fill can take with it: each phrase, then the token. */
const DROPPABLE = [...loadCatalogue().tokens.words.fills, ...loadCatalogue().tokens.words.legalFills].flatMap((f) => [...(f.phrases ?? []).map((p) => p.text), f.token]);
const PAIR_CHARS = [...new Set(G_PAIRS.flat())];
const holds = (s: string, ch: string) => s.split(ch).length - 1;
/** Whether a typed matched pair still holds a word or a printed detail, once the missing fills and their phrases are gone. */
function holdsSurvivor(inner: string, present: string[]): boolean {
  if (present.some((t) => inner.includes(t))) return true;
  let rest = inner;
  for (const x of DROPPABLE) rest = rest.split(x).join(" ");
  return /[\p{L}\p{N}]/u.test(rest);
}
/**
 * AUDIT 132 HA-3911: matched pairs survive. A typed matched pair that still holds a word or a printed detail prints both its
 * characters, so the output holds at least as many of each as there are such pairs. Not a pair that crosses another (only a
 * stray straight quote or apostrophe makes that): a removed pair may then take one of its marks.
 */
function pairLost(seg: string, o: string, present: string[]): boolean {
  // Nothing can be lost when the output holds every bracket and quote the sentence typed (the pairs are read only if not).
  if (PAIR_CHARS.every((ch) => holds(o, ch) >= holds(seg, ch))) return false;
  const need = new Map<string, number>();
  const spans = pairSpans(seg);
  // AUDIT 132 phase 4 (1450): a pair is skipped only when a STRAIGHT quote or apostrophe pair crosses it (a stray one makes
  // those); two bracket or curly-quote pairs that cross ("Go (home [now) {zip}] today.") are both read.
  const straight = ([a, b]: [number, number]) => seg[a] === seg[b];
  for (const [a, b] of spans) {
    if (spans.some(([c, d]) => ((a < c && c < b && b < d) || (c < a && a < d && d < b)) && (straight([a, b]) || straight([c, d])))) continue;
    if (!holdsSurvivor(seg.slice(a + 1, b), present)) continue;
    for (const ch of [seg[a]!, seg[b]!]) need.set(ch, (need.get(ch) ?? 0) + 1);
  }
  return [...need].some(([ch, count]) => holds(o, ch) < count);
}
/** AUDIT 132 HA-3909: a drop never leaves a comma against a colon the typed sentence did not hold ("Your address:, ..."). */
const colonComma = (seg: string, o: string) => /: ?,/u.test(o) && !/: ?,/u.test(seg);
/**
 * AUDIT 132 HA-3883: a sentence that starts with a matched straight quote and a fill never prints a matched quote then , ; :
 * HA-3911: nor that same quote then , ; : with its closer lost, when the typed pair still holds something that prints.
 */
function leadJoiner(seg: string, o: string, present: string[] = []): boolean {
  const s = seg.startsWith(" ") ? seg.slice(1) : seg;
  if (!/^["']\{/u.test(s) || !/^["'] ?[,;:]/u.test(o)) return false;
  const first = pairSpans(s).find(([a]) => a === 0);
  if (first === undefined) return false;
  return pairSpans(o).some(([a]) => a === 0) || (o[0] === s[0] && holdsSurvivor(s.slice(1, first[1]), present));
}

it("AUDIT 132 1316l: the checker's new reads, on known hits and controls", () => {
  expect([endLost("Hi ({zip}. {street}!)", "Hi"), endLost("Hi ({zip}. {street}!)", "Hi!"), endLost("Hi there", "Hi"), endLost("{zip}.", "")]).toEqual([true, false, false, false]);
  expect([leadJoiner('"{street}, {zip}."', '", 84121."'), leadJoiner('"{street}, {zip}."', '"84121."'), leadJoiner('"{street}, {zip}.', '", 84121.')]).toEqual([true, false, false]);
  expect(leadJoiner("'{number}' \"{brokerage},\"s.", '","s.')).toBe(false);
  expect([gapLost(".", ". \u0000 "), gapLost(".", '. \u0000 "'), gapLost(".", ". \u0000, '\""), gapLost(". ", ". \u0000 ")]).toEqual([true, true, false, false]);
  expect(onceEnds("Visit 12 Main St.\uE000. A J.\uE000? B St.\uE000... C Jo!\uE000!")).toBe("Visit 12 Main St. A J.? B St.... C Jo!");
  const street = ["12 Main St."];
  expect([bTermBad("Visit {street}.", "Visit 12 Main St..", ["."], street), bTermBad("At {street}?", "At 12 Main St.?", ["?"], street), bTermBad("Visit {street}.", "Visit 12 Main St.", ["."], street)]).toEqual([true, false, false]);
});

it("AUDIT 132 HA-3911: the checkers catch the auditor's two injected outputs, and pass the ruled ones", () => {
  const zip = ["{zip}"];
  // a lost closing quote after a leading comma
  expect(leadJoiner('"{street}, {zip}."', '", 84121.', zip)).toBe(true);
  expect(leadJoiner('"{street}, {zip}."', '"84121."', zip)).toBe(false);
  expect(pairLost('"{street}, {zip}."', '", 84121.', zip)).toBe(true);
  expect(pairLost('"{street}, {zip}."', '"84121."', zip)).toBe(false);
  expect(pairLost('Go ({zip} now.', 'Go (now.', [])).toBe(false);
  expect(pairLost('Go ({zip}) now.', 'Go now.', [])).toBe(false);
  expect(pairLost('Go ({zip} on) now.', 'Go (on now.', [])).toBe(true);
  // seed 2: a stray apostrophe pairs across the quotes a missing street empties, so its lost mark is no finding
  expect(pairLost("'Tis hi \"'{street}!?'\"", "'Tis hi!?", [])).toBe(false);
  // 1450: two bracket pairs that cross are read. The auditor's probe loses the "]" and is caught; the real output keeps it.
  expect(pairLost("Go (home [now) {zip}] today.", "Go (home [now) today.", [])).toBe(true);
  expect(pairLost("Go (home [now) {zip}] today.", "Go (home [now)] today.", [])).toBe(false);
  expect(pairLost("Go (home [now) {zip}] today.", "Go (home now) today.", [])).toBe(true);
  expect(pairLost("Go (home [now) {zip}] today.", "Go home [now] today.", [])).toBe(true);
  // a straight quote that crosses a bracket pair is still no finding
  expect(pairLost("Go (home 'now) {zip}' today.", "Go (home now) today.", [])).toBe(false);
  // a typed empty pair accounts for no lost space: Go "" now. without its zip
  expect(gapLost('""', ' \u0000 "" ')).toBe(true);
  expect(gapLost(' "" ', ' \u0000 "" ')).toBe(false);
  expect(gapLost(".", ". \u0000, '\"")).toBe(false);
  // HA-3909: a colon-comma nobody typed
  expect([colonComma("A: {street}, B", "A:, B"), colonComma("A: {street}, B", "A: B"), colonComma("A:, B", "A:, B")]).toEqual([true, false, false]);
});

describe("AUDIT 120 P4 ruling 4: generated property test (seed 1349, 2,500 texts x 8 subsets = 20,000 cases), same as ref_port.py prop", () => {
  it("the generator's phrases and pairs are the locked tokens'", () => {
    const w = loadCatalogue().tokens.words;
    const ph = (k: FillKey) => w.legalFills.find((f) => f.key === k)!.phrases ?? [];
    expect(ph("agentName")).toContainEqual({ text: G_START[1], replace: G_START[2] });
    for (const [k, text] of G_LEGAL_PH) expect(ph(k)).toContainEqual({ text });
    expect(w.dropPairs).toEqual(G_PAIRS);
  });

  // The run is cut into parts so that no one test nears vitest's 5 s timeout on a loaded machine (as one test it took 8 s
  // and failed the pre-push hook at load 117). Same cases: one PRNG stream, read in order (vitest runs a file's tests one after
  // another); the last test checks the whole run, so a part that did not run fails it (coverage counts every case).
  const PARTS = 5;
  const words = loadCatalogue().tokens.words;
  const r = mulberry32(SEED);
  const outs: string[] = [];
  const fails: string[] = [];
  const byProp: Record<string, number> = {};
  const cov = { cases: 0, changed: 0, sentence_removed: 0, typed_empty_pair: 0, pair_emptied: 0, f_adjacent: 0, f_glued: 0, f_abbr_pair: 0, f_tail: 0, f_apostrophe: 0, f_pieces: 0, f_term_glued: 0, f_term_end: 0, f_pair_comma: 0, f_value_end: 0, f_val_dot: 0, f_val_inc: 0, f_val_st: 0, f_val_jr: 0, f_val_bang: 0, f_val_q: 0, f_val_legal: 0, f_val_headline: 0, f_two_pieces: 0, f_quote_fill: 0 };
  let n = 0;
  for (let part = 1; part <= PARTS; part++) it(`generates and checks its cases, part ${part} of ${PARTS}`, () => {
    for (; n < Math.ceil((TEXTS * part) / PARTS); n++) {
      const { field, sents, vs } = genText(r, words);
      const text = sents.map((s) => s.map(typed).join("")).join(" ");
      expect(sanitize(text), "the generator writes clean text").toBe(text);
      const fills = field === "legal" ? words.legalFills : words.fills;
      const V = G_VALUES[field === "legal" ? "legal" : "note"][vs]!;
      const inSegs = propSplit(text);
      // Q3 (b-term): each typed sentence's runs of . ! ?, read once per text (they do not depend on which fills are present).
      // (c, e): a sentence's output depends only on the values of the fills whose token it holds (a phrase holds its
      // fill's token), so each distinct input is filled once per text and the result reused across the eight subsets.
      const segFills = inSegs.map((seg) => fills.filter((f) => seg.includes(f.token)));
      const segOut = new Map<string, string>();
      const segRuns = inSegs.map((seg) => termRuns(seg));
      if (emptyPairs(text) > 0) cov.typed_empty_pair += 1;
      // AUDIT 132 (1316l): texts whose own fills take a value of each ending, per field; the shapes HA-3882 and HA-3883 need.
      const held = fills.filter((f) => text.includes(f.token)).map((f) => V[f.key]!);
      const ends = (re: RegExp) => held.some((v) => re.test(v));
      if (ends(/\bInc\.$/)) cov.f_val_inc += 1;
      if (ends(/\bSt\.$/)) cov.f_val_st += 1;
      if (ends(/\bJr\.$/)) cov.f_val_jr += 1;
      if (held.some((v) => v.endsWith(".") && !/\b(Inc|St|Jr)\.$/.test(v))) cov.f_val_dot += 1;
      if (ends(/!$/)) cov.f_val_bang += 1;
      if (ends(/\?$/)) cov.f_val_q += 1;
      if (field === "legal" && ends(/[.!?]$/)) cov.f_val_legal += 1;
      if (field === "headline" && ends(/[.!?]$/)) cov.f_val_headline += 1;
      if (/[([\u201c\u2018\u00ab"']\{[^{}]*\}[.!?]+ \{[^{}]*\}[.!?]+/u.test(text)) cov.f_two_pieces += 1;
      if (/(^| )["']\{/u.test(text)) cov.f_quote_fill += 1;
      // Q2: texts holding each family the auditor's targeted rows held (counted on the text, the same way in both ports).
      const tc = [...text];
      if (text.includes("}{")) cov.f_adjacent += 1;
      if (tc.some((ch, i) => (ch === "{" && i > 0 && isW(tc[i - 1])) || (ch === "}" && i + 1 < tc.length && isW(tc[i + 1])))) cov.f_glued += 1;
      if (G_PAIRS.some(([o]) => G_ABBR.some((ab) => text.includes(o + ab + " {")))) cov.f_abbr_pair += 1;
      if (G_TAIL_WITH.some((w) => text.includes(w + " {")) || G_TAIL_LIC.some((w) => text.includes(w + " #{")) || text.includes("real estate agents")) cov.f_tail += 1;
      if (G_APOS.some((w) => text.includes(w))) cov.f_apostrophe += 1;
      if (/[.!?] \{[^{}]*\}[.!?]+ /u.test(text)) cov.f_pieces += 1;
      if (/[.!?][([\u201c\u2018\u00ab"']?\{[^{}]*\}[)\]\u201d\u2019\u00bb"']?[.!?]/u.test(text)) cov.f_term_glued += 1;
      if (/[.!?][([\u201c\u2018\u00ab"']?\{[^{}]*\}[)\]\u201d\u2019\u00bb"']?[.!?]+[)\]\u201d\u2019\u00bb"']*( |$)/u.test(text)) cov.f_term_end += 1;
      if (/\{[^{}]*\}, \{[^{}]*\}[)\]\u201d\u2019\u00bb"'][^ .!?]/u.test(text)) cov.f_pair_comma += 1;
      // Which units start a sentence of the checker's own cut (where a phrase's replacement may stand). Offsets in UTF-16
      // units here and code points in Python: only equality of offsets is read, so both agree.
      const segAt = new Set<number>();
      let at = 0;
      for (const seg of inSegs) {
        segAt.add(at + (seg.startsWith(" ") ? 1 : 0));
        at += seg.length;
      }
      const starts = new Set<string>();
      at = 0;
      sents.forEach((s, si) => {
        if (si > 0) at += 1;
        s.forEach((u, ui) => {
          if (segAt.has(at)) starts.add(`${si},${ui}`);
          at += typed(u).length;
        });
      });
      for (let mask = 0; mask < 8; mask++) {
        const values: Partial<Record<FillKey, string>> = {};
        fills.forEach((f, i) => {
          if ((mask >> i) & 1) values[f.key] = V[f.key]!;
        });
        const missing = fills.filter((f) => values[f.key] === undefined).map((f) => f.token);
        const out = fillWords(text, values, field);
        outs.push(out);
        cov.cases += 1;
        // The oracle once, with each dropped fill marked U+0000 (b-words, b-gap); want is it without the marks (neither the
        // typed text nor a value holds U+0000: the generator writes sanitised text).
        const marked = sents.map((s, si) => s.map((u, ui) => kept(u, values, words.legalFills, starts.has(`${si},${ui}`), "\u0000")).join("")).join(" ");
        const plain = marked.split("\u0000").join("");
        const want = onceEnds(plain);
        if (want !== plain.split("\uE000").join("")) cov.f_value_end += 1;
        const bad: string[] = [];
        if (mask === 7 && out !== want) bad.push("a");
        if (solid(out) !== solid(want)) bad.push("b-solid");
        if (!isSubseq(out, want)) bad.push("b-order");
        if (out.includes("  ") || out !== out.trim()) bad.push("b-space");
        // (b), exact where the auditor's rows were (AUDIT 120 P5 final review): the words print whole, in order, none glued to
        // the next (HA-3830, HA-3831); a gap keeps a space when it typed more spaces than runs of dropped fills, each of which
        // may take one adjoining space (HA-3832).
        const wo = wordsGaps(out);
        const wk = wordsGaps(marked.split("\uE000").join(""));
        if (JSON.stringify(wo.ws) !== JSON.stringify(wk.ws)) bad.push("b-words");
        else if (wo.gaps.some((g, i) => gapLost(g, wk.gaps[i]!))) bad.push("b-gap");
        let cur = 0;
        for (const seg of inSegs) {
          if (missing.some((t) => seg.includes(t))) continue;
          let u = seg;
          for (const f of fills) if (values[f.key] !== undefined) u = u.split(f.token).join(values[f.key]! + "\uE000");
          u = onceEnds(u);
          if (cur === 0 && u.startsWith(" ") && out.startsWith(u.slice(1))) {
            cur = u.length - 1;
            continue;
          }
          const p = out.indexOf(u, cur);
          if (p < 0) {
            bad.push("b-untouched");
            break;
          }
          cur = p + u.length;
        }
        // (c), sentence by sentence (AUDIT 120 P5): each sentence of the typed text, cut the checker's own way (propSplit) and
        // filled on its own, is not only punctuation where a drop touched it (removed whole is ""); and (e) the words print as
        // those sentences' outputs joined by one space: a drop never reaches another sentence, and the checker's cut and the
        // rule's agree. (Re-cutting the output instead would read a new end where a drop left a "." against a closing quote.)
        const per: string[] = [];
        for (const [si, seg] of inSegs.entries()) {
          const own: Partial<Record<FillKey, string>> = {};
          for (const f of segFills[si]!) if (values[f.key] !== undefined) own[f.key] = values[f.key]!;
          const key = `${si}|${JSON.stringify(own)}`;
          let o = segOut.get(key);
          if (o === undefined) {
            o = fillWords(seg, own, field);
            segOut.set(key, o);
          }
          if (o !== "" && onlyP(o) && missing.some((t) => seg.includes(t))) bad.push("c");
          // Q3 (b-term), AUDIT 132 HA-3851: no printed run joins two typed runs (bTermBad).
          if (bTermBad(seg, o, segRuns[si]!, Object.values(own))) bad.push("b-term");
          if (endLost(seg, o)) bad.push("f-end");
          const printed = segFills[si]!.filter((f) => own[f.key] !== undefined).map((f) => f.token);
          if (leadJoiner(seg, o, printed)) bad.push("g-lead");
          if (pairLost(seg, o, printed)) bad.push("h-pair");
          if (colonComma(seg, o)) bad.push("i-colon");
          // AUDIT 132 HA-3852 (b-comma): a drop never leaves a comma after a space the typed sentence did not hold ("Hi , today.").
          if (o.includes(" ,") && !seg.includes(" ,")) bad.push("b-comma");
          if (o !== "") per.push(o);
        }
        if (per.join(" ") !== out) bad.push("e");
        if (emptyPairs(out) > emptyPairs(text)) bad.push("d");
        if (out !== want) cov.changed += 1;
        if (out !== "" && propSplit(out).length < inSegs.length) cov.sentence_removed += 1;
        if (mask < 7 && emptyPairs(want) > emptyPairs(out)) cov.pair_emptied += 1;
        if (bad.length > 0) {
          for (const x of new Set(bad.map((b) => b.split("-")[0]!))) byProp[x] = (byProp[x] ?? 0) + 1;
          if (fails.length < 12) fails.push(`${bad.join(",")} ${field} ${mask} ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
        }
      }
    }
  });

  it("(a) all fills present = plain substitution; (b) outside the dropped spans nothing changes or moves; (c) no sentence a drop touched is only punctuation; (d) no empty pair that was not typed empty; (e) each sentence is filled on its own; (f) a sentence that keeps a word keeps its end; (g) no comma left after an opening quote; (h) a matched pair that still holds something keeps both its characters; (i) no comma left after a colon; and both ports print the same bytes", () => {
    expect({ byProp, fails }).toEqual({ byProp: {}, fails: [] });
    expect(cov).toEqual(COVERAGE);
    expect(sha256Hex(outs.join("\n"))).toBe(OUTPUTS_SHA256);
  });
});
