#!/usr/bin/env node
// `pnpm check`: format, lint, typecheck and unit/contract tests for what the current branch
// changed, instead of the whole workspace. Meant for the inner loop (after each implementation
// step); CI still runs every check in full, so this never replaces it.
//
// Changed files = diff against the merge base with the remote's default branch, plus staged,
// unstaged and untracked files. Selection:
//   - format/lint:  the changed files only (ESLint cache on); everything if lint config changed.
//   - typecheck:    changed workspace packages and every package that depends on them.
//   - test:         the same packages, each with `vitest --changed` (tests whose import graph
//                   reaches a changed file). Non-code files (JSON, SQL, Markdown, …) are not in
//                   the import graph when read through `fs`, so they are matched by name: a test
//                   that mentions the file runs; a package whose non-test source mentions it
//                   runs in full.
//   - contract:     `pnpm test:contract` when contracts, data-mock or db are affected.
//   - Root toolchain files (package.json, lockfile, tsconfig.base.json, …) run everything.
//
// Usage: pnpm check [--base <ref>] [--all] [--only format,lint,typecheck,test,contract] [--dry-run]
//   --base <ref>  compare with this ref instead (`--base HEAD` = uncommitted changes only);
//                 also settable as CHECK_BASE.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";

const argv = process.argv.slice(2);
const option = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const STEPS = ["format", "lint", "typecheck", "test", "contract"];
const steps = new Set(option("--only")?.split(",") ?? STEPS);
const dryRun = argv.includes("--dry-run");
let runAll = argv.includes("--all");

const git = (...args) => {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
};
const lines = (s) => (s ? s.split("\n").filter(Boolean) : []);

process.chdir(git("rev-parse", "--show-toplevel") ?? process.cwd());

// --- base ------------------------------------------------------------------------------------

function defaultBranchRef() {
  const local = git("symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD");
  if (local) return local;
  const remote = git("ls-remote", "--symref", "origin", "HEAD")?.match(
    /^ref: refs\/heads\/(\S+)\s+HEAD/m,
  )?.[1];
  if (!remote) return null;
  git("fetch", "-q", "origin", `+refs/heads/${remote}:refs/remotes/origin/${remote}`);
  git("remote", "set-head", "origin", remote);
  return `origin/${remote}`;
}

function resolveBase() {
  const explicit = option("--base") ?? process.env.CHECK_BASE;
  const ref = explicit ?? defaultBranchRef();
  if (!ref || !git("rev-parse", "--verify", "-q", `${ref}^{commit}`)) return null;
  let sha = git("merge-base", "HEAD", ref);
  if (!sha && git("rev-parse", "--is-shallow-repository") === "true") {
    git("fetch", "-q", "--deepen=500", "origin");
    sha = git("merge-base", "HEAD", ref);
  }
  return sha ? { ref, sha } : null;
}

const base = runAll ? null : resolveBase();
if (!runAll && !base) {
  console.warn("check: no merge base found (pass --base <ref>); running everything.");
  runAll = true;
}

const changed = runAll
  ? []
  : [
      ...new Set([
        ...lines(git("diff", "--name-only", base.sha, "HEAD")),
        ...lines(git("diff", "--name-only", "--cached")),
        ...lines(git("ls-files", "--others", "--modified", "--exclude-standard")),
      ]),
    ].sort();

// --- workspace --------------------------------------------------------------------------------

const packages = ["apps", "packages"]
  .flatMap((d) => (existsSync(d) ? readdirSync(d).map((n) => join(d, n)) : []))
  .filter((dir) => existsSync(join(dir, "package.json")))
  .map((dir) => {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
    return { dir, name: pkg.name, scripts: pkg.scripts ?? {}, deps: Object.keys(deps) };
  });
const byName = new Map(packages.map((p) => [p.name, p]));
const ownerOf = (file) => packages.find((p) => file.startsWith(`${p.dir}/`));

// --- classification ---------------------------------------------------------------------------

const GLOBAL =
  /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|tsconfig\.base\.json|\.nvmrc)$/;
const LINT_ALL = /^(eslint[^/]*\.mjs|packages\/eslint-plugin-i18n\/src\/)/;
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/;
const TEST = /\.test\.(ts|tsx)$/;
const NO_TEST_IMPACT = /(^|\/)(README|CHANGELOG)\.md$|^docs\/|^\.github\//;
// Names too generic to match by text; changes to them are handled elsewhere (forceRerunTriggers,
// GLOBAL, typecheck).
const GENERIC_NAMES = new Set(["package.json", "tsconfig.json", "index.ts", ".gitignore"]);
const IMPORT_LINE = /^\s*(import|export)\b|\bfrom\s+["']|\bimport\(\s*["']/;
const COMMENT_LINE = /^\s*(\/\/|\/?\*)/;

const direct = new Set(); // package names with changed (or referenced) files
const fullRun = new Set(); // packages whose whole test suite must run
const extraTests = new Map(); // package name -> test files (package-relative) to run explicitly
let lintAll = false;

/** Text references to a non-code file, which the Vitest import graph may not see. */
function matchReferences(needle, pathspecs = ["apps", "packages"]) {
  const hits = git("grep", "--untracked", "-n", "-F", "-e", needle, "--", ...pathspecs);
  // A path-like string literal ending in the name ("../messages/hu.json", "migrations"), not
  // prose that merely mentions it.
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pathLiteral = new RegExp(`["'\`][^"'\`\\s]*\\b${escaped}["'\`]`);
  for (const hit of lines(hits)) {
    const [file, , ...rest] = hit.split(":");
    const text = rest.join(":");
    const pkg = ownerOf(file);
    if (!pkg || !CODE.test(file) || COMMENT_LINE.test(text)) continue;
    if (IMPORT_LINE.test(text)) {
      direct.add(pkg.name); // in the import graph: typecheck it; `vitest --changed` sees it
      continue;
    }
    if (!pathLiteral.test(text)) continue;
    direct.add(pkg.name);
    if (TEST.test(file)) {
      const set = extraTests.get(pkg.name) ?? new Set();
      set.add(relative(pkg.dir, file));
      extraTests.set(pkg.name, set);
    } else if (CODE.test(file)) {
      fullRun.add(pkg.name); // read through a helper: be safe, run the package's suite
    }
  }
}

for (const file of changed) {
  if (GLOBAL.test(file)) runAll = true;
  if (LINT_ALL.test(file)) lintAll = true;
  const pkg = ownerOf(file);
  if (pkg) direct.add(pkg.name);
  if (CODE.test(file) || NO_TEST_IMPACT.test(file)) continue;
  const name = basename(file);
  if (!GENERIC_NAMES.has(name)) matchReferences(name);
  // e.g. packages/db/migrations/*.sql is read as a directory, not by file name.
  if (pkg && dirname(file) !== pkg.dir) matchReferences(basename(dirname(file)), [pkg.dir]);
}

// Changed packages plus everything that depends on them (workspace packages are consumed as
// source, so a change in a dependency can break a dependent's types and tests).
const affected = new Set(direct);
for (const queue = [...direct]; queue.length;) {
  const name = queue.shift();
  for (const p of packages) {
    if (p.deps.includes(name) && !affected.has(p.name)) {
      affected.add(p.name);
      queue.push(p.name);
    }
  }
}
const ordered = (names) => packages.filter((p) => names.has(p.name));
const withScript = (names, script) => ordered(names).filter((p) => p.scripts[script]);
const filters = (pkgs) => pkgs.map((p) => `--filter=${p.name}`);

// --- plan -------------------------------------------------------------------------------------

const commands = []; // [step, label, cmd, args]
const add = (step, label, cmd, args) => steps.has(step) && commands.push([step, label, cmd, args]);
const existing = changed.filter((f) => existsSync(f));

if (runAll) {
  add("format", "all files", "pnpm", ["format:check"]);
  add("lint", "all files", "pnpm", ["lint"]);
  add("typecheck", "all packages", "pnpm", ["typecheck"]);
  add("test", "all packages", "pnpm", ["test"]);
  add("contract", "all suites", "pnpm", ["test:contract"]);
} else {
  if (existing.length)
    add("format", `${existing.length} changed file(s)`, "pnpm", [
      "exec",
      "prettier",
      "--check",
      "--ignore-unknown",
      ...existing,
    ]);
  const lintable = existing.filter((f) => CODE.test(f));
  if (lintAll) add("lint", "all files (lint config changed)", "pnpm", ["lint"]);
  else if (lintable.length)
    add("lint", `${lintable.length} changed file(s)`, "pnpm", [
      "exec",
      "eslint",
      "--cache",
      "--cache-location",
      "node_modules/.cache/eslint/",
      "--cache-strategy",
      "content",
      "--no-warn-ignored",
      "--max-warnings=0",
      ...lintable,
    ]);

  const typecheck = withScript(affected, "typecheck");
  if (typecheck.length)
    add("typecheck", typecheck.map((p) => p.name).join(" "), "pnpm", [
      ...filters(typecheck),
      "run",
      "typecheck",
    ]);

  const full = withScript(fullRun, "test");
  const partial = withScript(affected, "test").filter((p) => !fullRun.has(p.name));
  if (full.length)
    add("test", `full suite: ${full.map((p) => p.name).join(" ")}`, "pnpm", [
      ...filters(full),
      "run",
      "test",
    ]);
  if (partial.length)
    add("test", `changed only: ${partial.map((p) => p.name).join(" ")}`, "pnpm", [
      ...filters(partial),
      "run",
      "test",
      "--changed",
      base.sha,
    ]);
  for (const [name, files] of extraTests) {
    if (fullRun.has(name) || !byName.get(name)?.scripts.test) continue;
    add("test", `${name}: tests reading changed files`, "pnpm", [
      `--filter=${name}`,
      "run",
      "test",
      ...files,
    ]);
  }

  if (["@churchy/contracts", "@churchy/data-mock", "@churchy/db"].some((n) => affected.has(n)))
    add("contract", "contracts/adapters affected", "pnpm", ["test:contract"]);
}

// --- run --------------------------------------------------------------------------------------

if (runAll) console.log("check: running everything");
else {
  console.log(
    `check: ${changed.length} changed file(s) since ${base.ref} (${base.sha.slice(0, 9)})`,
  );
  console.log(`check: affected packages: ${[...affected].join(" ") || "none"}`);
}
if (!commands.length) {
  console.log("check: nothing to check.");
  process.exit(0);
}

const failed = [];
for (const [step, label, cmd, args] of commands) {
  console.log(`\n▶ ${step}: ${label}`);
  if (dryRun) {
    console.log(`  ${cmd} ${args.join(" ")}`);
    continue;
  }
  const { status } = spawnSync(cmd, args, { stdio: "inherit" });
  if (status !== 0) failed.push(`${step} (${label})`);
}

if (affected.has("@churchy/web") && changed.some((f) => /^apps\/web\/(app|components)\//.test(f)))
  console.log(
    "\ncheck: routes/components changed. E2E is not run here; if a spec covers them, run it alone:\n" +
      "  pnpm build && pnpm e2e e2e/<spec>.spec.ts --trace off",
  );

if (failed.length) {
  console.error(`\ncheck: failed: ${failed.join(", ")}`);
  process.exit(1);
}
if (!dryRun) console.log("\ncheck: all selected checks passed.");
