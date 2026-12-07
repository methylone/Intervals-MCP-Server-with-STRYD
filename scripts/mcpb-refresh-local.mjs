#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Refresh the locally installed Claude Desktop MCPB extension from this repo,
 * without packing and re-installing a bundle.
 *
 * The installed extension runs its own copy of build/ and node_modules/, and
 * reports the version from its own package.json (build/version.js reads the
 * neighbouring package.json at runtime). A build/-only refresh therefore leaves
 * stale dependencies and a stale version. This script updates all three:
 *
 *   1. build/        <- repo build/ (run `npm run build` first; the npm script does)
 *   2. node_modules/ <- a production-only install (`npm ci --omit=dev`) made in a
 *                       temporary staging dir from this repo's package-lock.json
 *   3. "version"     <- repo package.json version, edited in place in the
 *                       extension's package.json and manifest.json (field only)
 *
 * It never touches anything else in the extension dir (build.bak-*, *.bak-*,
 * LICENSE, README.md, user_config state). Rollback = check out an older commit
 * and run this again. Restarting Claude Desktop is still a manual step: the
 * running extension keeps the old code in memory until then.
 *
 * Usage:
 *   npm run mcpb:refresh-local              # build + refresh
 *   node scripts/mcpb-refresh-local.mjs --dry-run
 * Override the extension dir with MCPB_EXT_DIR=<path>.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");

const repoPkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf-8"));
const repoManifest = JSON.parse(readFileSync(join(repoRoot, "manifest.json"), "utf-8"));
const extDir =
  process.env.MCPB_EXT_DIR ??
  join(
    homedir(),
    "Library/Application Support/Claude/Claude Extensions",
    `local.mcpb.${repoManifest.author?.name ?? "methylone"}.${repoManifest.name}`,
  );

function fail(msg) {
  console.error(`mcpb-refresh-local: ${msg}`);
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  console.error(`$ ${cmd} ${args.join(" ")}`);
  if (!dryRun) execFileSync(cmd, args, { stdio: "inherit", ...opts });
}

/** Replace the top-level "version" value in a JSON file without reformatting it. */
function setVersion(file, version) {
  const text = readFileSync(file, "utf-8");
  const before = JSON.parse(text).version;
  const next = text.replace(/"version"(\s*):(\s*)"[^"]*"/, `"version"$1:$2"${version}"`);
  if (JSON.parse(next).version !== version) fail(`could not set top-level version in ${file}`);
  console.error(`version ${file}: ${before} -> ${version}`);
  if (!dryRun) writeFileSync(file, next);
}

// --- Preconditions -----------------------------------------------------------
if (!existsSync(join(extDir, "manifest.json"))) {
  fail(`extension not found at ${extDir} (install the .mcpb once, or set MCPB_EXT_DIR)`);
}
const extManifest = JSON.parse(readFileSync(join(extDir, "manifest.json"), "utf-8"));
if (extManifest.name !== repoManifest.name) {
  fail(`extension manifest name "${extManifest.name}" != repo "${repoManifest.name}"`);
}
if (!existsSync(join(repoRoot, "build/index.js"))) fail("repo build/ missing — run `npm run build`");

console.error(`extension: ${extDir}${dryRun ? "  (dry run — nothing is written)" : ""}`);

// --- 1. build/ ---------------------------------------------------------------
run("rsync", ["-a", "--delete", `${join(repoRoot, "build")}/`, `${join(extDir, "build")}/`]);

// --- 2. node_modules/ (production deps only, from the lockfile) --------------
const stage = mkdtempSync(join(tmpdir(), "mcpb-refresh-"));
try {
  copyFileSync(join(repoRoot, "package.json"), join(stage, "package.json"));
  copyFileSync(join(repoRoot, "package-lock.json"), join(stage, "package-lock.json"));
  run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: stage });
  run("rsync", ["-a", "--delete", `${join(stage, "node_modules")}/`, `${join(extDir, "node_modules")}/`]);
} finally {
  rmSync(stage, { recursive: true, force: true });
}

// --- 3. version fields -------------------------------------------------------
setVersion(join(extDir, "package.json"), repoPkg.version);
setVersion(join(extDir, "manifest.json"), repoPkg.version);

// --- Verify what the extension will actually run -----------------------------
if (!dryRun) {
  const { getPackageVersion } = await import(pathToFileURL(join(extDir, "build/version.js")).href);
  const reported = getPackageVersion();
  if (reported !== repoPkg.version) fail(`extension reports ${reported}, expected ${repoPkg.version}`);
  // Loading the tool list through the extension's own cli.js exercises its
  // build/ against its node_modules/; the count must match the repo build.
  const toolCount = (dir) =>
    JSON.parse(execFileSync("node", [join(dir, "build/cli.js"), "list"], { encoding: "utf-8" })).length;
  const extTools = toolCount(extDir);
  const repoTools = toolCount(repoRoot);
  if (extTools !== repoTools) fail(`extension lists ${extTools} tools, repo build lists ${repoTools}`);
  const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf-8" }).trim();
  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: repoRoot, encoding: "utf-8" }).trim();
  console.error(`ok: version ${reported}, ${extTools} tools, built from ${sha}${dirty ? " (+ uncommitted changes)" : ""}`);
}
console.error("Next: restart Claude Desktop so the extension loads the new code.");
