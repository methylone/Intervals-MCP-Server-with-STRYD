// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Source conventions guard.
 *
 * Three project rules in AGENTS.md ("Project conventions") previously had no
 * mechanism and were enforced only by reading the doc:
 *
 *   1. no `console.log(` under src/ — stdout is the MCP stdio transport;
 *   2. one-way imports — src/core/** and src/utils/** never import from
 *      extensions/ (the dependency arrow points extensions → core, not back);
 *   3. every src/**\/*.ts carries the SPDX license identifier on line 1, or on
 *      line 2 when line 1 is a `#!` shebang.
 *
 * The rules stay written in AGENTS.md until this guard has been observed to
 * fire in practice (rule-retirement survey 2026-09-06, §4-2: "retirement is the
 * rail run backwards" — the prose is retired only after the mechanism proves
 * it holds the line, not at the moment the mechanism is written).
 *
 * Each predicate is a pure function over (relPath, source) so it can be given a
 * fixture string directly; the negative controls below do exactly that, so a
 * green run means the checks have teeth rather than merely finding nothing.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(__dirname, "..", "src");
const repoRoot = join(__dirname, "..");

const SPDX_LINE = "// SPDX-License-Identifier: AGPL-3.0-or-later";

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

/** Repo-relative POSIX path, so failure messages name the file portably. */
function relPosix(file: string): string {
  return relative(repoRoot, file).split("\\").join("/");
}

/** True when the source contains a console.log call site. */
function hasConsoleLog(_relPath: string, source: string): boolean {
  return /console\.log\(/.test(source);
}

/**
 * True when a core/ or utils/ file imports from extensions/. Only those two
 * trees are constrained; extensions/ importing core/ is the allowed direction.
 */
function hasBackwardsExtensionImport(relPath: string, source: string): boolean {
  if (!/^src\/(core|utils)\//.test(relPath)) return false;
  const specifiers = source.matchAll(
    /(?:\bimport\b|\bexport\b)[\s\S]*?\bfrom\s*["']([^"']+)["']/g,
  );
  for (const m of specifiers) {
    if (m[1].includes("extensions/")) return true;
  }
  return false;
}

/** True when the SPDX identifier is missing from line 1 (or line 2 after `#!`). */
function missingSpdxHeader(_relPath: string, source: string): boolean {
  const lines = source.split("\n");
  const first = (lines[0] ?? "").trim();
  if (first === SPDX_LINE) return false;
  if (first.startsWith("#!")) return (lines[1] ?? "").trim() !== SPDX_LINE;
  return true;
}

type SourceFile = { relPath: string; source: string };

function readAllSources(): SourceFile[] {
  return listTsFiles(srcRoot).map((file) => ({
    relPath: relPosix(file),
    source: readFileSync(file, "utf-8"),
  }));
}

describe("source conventions (AGENTS.md project conventions)", () => {
  const files = readAllSources();

  it("finds source files to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("no src file calls console.log (stdout is the stdio transport)", () => {
    const offenders = files
      .filter((f) => hasConsoleLog(f.relPath, f.source))
      .map((f) => f.relPath);
    expect(offenders, `console.log found in: ${offenders.join(", ")}`).toEqual(
      [],
    );
  });

  it("core/ and utils/ do not import from extensions/", () => {
    const offenders = files
      .filter((f) => hasBackwardsExtensionImport(f.relPath, f.source))
      .map((f) => f.relPath);
    expect(
      offenders,
      `backwards extensions/ import in: ${offenders.join(", ")}`,
    ).toEqual([]);
  });

  it("every src file carries the SPDX license header", () => {
    const offenders = files
      .filter((f) => missingSpdxHeader(f.relPath, f.source))
      .map((f) => f.relPath);
    expect(offenders, `missing SPDX header in: ${offenders.join(", ")}`).toEqual(
      [],
    );
  });

  // Negative controls: each predicate must flag a known-bad fixture.
  it("flags a console.log fixture", () => {
    expect(hasConsoleLog("src/core/x.ts", 'console.log("x");\n')).toBe(true);
  });

  it("flags a core file importing from extensions/", () => {
    expect(
      hasBackwardsExtensionImport(
        "src/core/x.ts",
        'import type { A } from "../extensions/stryd/types.js";\n',
      ),
    ).toBe(true);
    // ...and does not constrain the allowed direction.
    expect(
      hasBackwardsExtensionImport(
        "src/extensions/stryd/x.ts",
        'import { c } from "../../core/types.js";\n',
      ),
    ).toBe(false);
  });

  it("flags a file whose first line is not the SPDX header", () => {
    expect(missingSpdxHeader("src/utils/x.ts", 'import { z } from "zod";\n')).toBe(
      true,
    );
  });

  // Positive control: shebang then SPDX must pass (src/index.ts, src/cli.ts).
  it("accepts a shebang followed by the SPDX header", () => {
    expect(
      missingSpdxHeader(
        "src/index.ts",
        `#!/usr/bin/env node\n${SPDX_LINE}\nimport "./config.js";\n`,
      ),
    ).toBe(false);
  });
});
