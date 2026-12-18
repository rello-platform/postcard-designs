// lock-history (Q1, KA 1300): published.lock.json keeps every line, entries and files, of the lock at every v* tag, the
// latest first. Run by .husky/pre-push from the repo root; tests/2-published-lock.test.ts runs it against synthetic tags.
//
//   no v* tag yet   → passes, and says so (before v0.1.0 there is nothing older to keep);
//   a shallow clone → CANNOT VERIFY, exit 1 (its tags and their trees may be missing: not verified is not fine);
//   a tag whose lock is missing or does not parse → exit 1 (unreadable is not "nothing to keep");
//   a line changed or dropped since any tag → exit 1, naming the line and the tag.
//
// Local git only: no network call. It reads the tags this clone has; a normal clone or fetch brings every tag on main.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lockHistoryProblems } from "../src/validate.js";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function main(): number {
  const root = git("rev-parse", "--show-toplevel");
  if (git("rev-parse", "--is-shallow-repository") === "true") {
    console.error("[lock-history] ✗ CANNOT VERIFY: this clone is shallow, so its v* tags may be missing. Run `git fetch --unshallow --tags`.");
    return 1;
  }
  let current: unknown;
  try {
    current = JSON.parse(readFileSync(join(root, "published.lock.json"), "utf8"));
  } catch (err) {
    console.error(`[lock-history] ✗ cannot read published.lock.json: ${(err as Error).message}`);
    return 1;
  }
  const tags = git("tag", "--list", "v*", "--sort=-v:refname").split("\n").filter(Boolean);
  if (tags.length === 0) {
    console.warn("[lock-history] no v* tag yet: nothing older to compare (the first tag starts the history)");
    return 0;
  }
  let bad = 0;
  for (const tag of tags) {
    let older: unknown;
    try {
      older = JSON.parse(git("show", `${tag}:published.lock.json`));
    } catch (err) {
      console.error(`[lock-history] ✗ cannot read published.lock.json at ${tag}: ${(err as Error).message.split("\n")[0]}`);
      bad++;
      continue;
    }
    for (const p of lockHistoryProblems(older, current, tag)) {
      console.error(`[lock-history] ✗ ${p.code} ${p.where}: ${p.message}`);
      bad++;
    }
  }
  if (bad > 0) {
    console.error(`[lock-history] ✗ ${bad} problem(s) against the locks at ${tags.join(", ")}. A published line never changes or goes.`);
    return 1;
  }
  console.warn(`[lock-history] published.lock.json keeps every line of the latest ${tags[0]} and ${tags.length - 1} older tag(s)`);
  return 0;
}

process.exit(main());
