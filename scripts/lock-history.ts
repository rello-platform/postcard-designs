// lock-history (Q1, KA 1300): published.lock.json keeps every line, entries and files, of the lock at every v* tag, the
// latest first; and catalogue/retired.v1.json only grows (4a, KA 14:45Z: a retired version is never brought back, and every
// retired name is an entry of the catalogue). Run by .husky/pre-push from the repo root; tests/2-published-lock.test.ts
// runs it against synthetic tags.
//
//   no v* tag yet   → passes, and says so (before v0.1.0 there is nothing older to keep);
//   a shallow clone → CANNOT VERIFY, exit 1 (its tags and their trees may be missing: not verified is not fine);
//   a lock or retired list, here or at a tag, that is missing or does not parse → exit 1 (unreadable is not "nothing");
//   a line changed or dropped since any tag, or a retired name dropped since any tag → exit 1, naming it and the tag;
//   a retired name that is not an entry of catalogue/designs.json → exit 1.
//
// Local git only: no network call. It reads the tags this clone has; a normal clone or fetch brings every tag on main.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lockHistoryProblems, retiredHistoryProblems, retiredProblems } from "../src/validate.js";
import type { DesignEntry } from "../src/types.js";

const RETIRED = "catalogue/retired.v1.json";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function main(): number {
  const root = git("rev-parse", "--show-toplevel");
  if (git("rev-parse", "--is-shallow-repository") === "true") {
    console.error("[lock-history] ✗ CANNOT VERIFY: this clone is shallow, so its v* tags may be missing. Run `git fetch --unshallow --tags`.");
    return 1;
  }
  const here: Record<string, unknown> = {};
  for (const rel of ["published.lock.json", RETIRED, "catalogue/designs.json"]) {
    try {
      here[rel] = JSON.parse(readFileSync(join(root, rel), "utf8"));
    } catch (err) {
      console.error(`[lock-history] ✗ cannot read ${rel}: ${(err as Error).message.split("\n")[0]}`);
      return 1;
    }
  }
  let bad = 0;
  const say = (p: { code: string; where: string; message: string }) => {
    console.error(`[lock-history] ✗ ${p.code} ${p.where}: ${p.message}`);
    bad++;
  };
  const designs = ((here["catalogue/designs.json"] as { designs?: DesignEntry[] }).designs ?? []);
  retiredProblems(here[RETIRED], designs).forEach(say);

  const tags = git("tag", "--list", "v*", "--sort=-v:refname").split("\n").filter(Boolean);
  if (tags.length === 0 && bad === 0) {
    console.warn("[lock-history] no v* tag yet: nothing older to compare (the first tag starts the history)");
    return 0;
  }
  for (const tag of tags) {
    for (const [rel, check] of [["published.lock.json", lockHistoryProblems], [RETIRED, retiredHistoryProblems]] as const) {
      let older: unknown;
      try {
        older = JSON.parse(git("show", `${tag}:${rel}`));
      } catch (err) {
        console.error(`[lock-history] ✗ cannot read ${rel} at ${tag}: ${(err as Error).message.split("\n")[0]}`);
        bad++;
        continue;
      }
      check(older, here[rel], tag).forEach(say);
    }
  }
  if (bad > 0) {
    console.error(`[lock-history] ✗ ${bad} problem(s)${tags.length ? ` against ${tags.join(", ")}` : ""}. A published line never changes or goes; a retired version stays retired.`);
    return 1;
  }
  console.warn(`[lock-history] published.lock.json and ${RETIRED} keep every line of the latest ${tags[0]} and ${tags.length - 1} older tag(s)`);
  return 0;
}

process.exit(main());
