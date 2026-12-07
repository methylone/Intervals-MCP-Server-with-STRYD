// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Security & README documentation drift guard.
 *
 * Ensures SECURITY.md, SECURITY.ja.md, README.md, and README.ja.md stay in sync
 * with the `writesAccount: true` surface in `src/tool-registry.ts` (and never
 * regress to stale "calendar events only / four tools" claims).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { TOOLS } from "../src/tool-registry.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, "..");

const SECURITY_DOCS = ["SECURITY.md", "SECURITY.ja.md"] as const;
const ALL_SYNCED_DOCS = [
  "SECURITY.md",
  "SECURITY.ja.md",
  "README.md",
  "README.ja.md",
] as const;

const STALE_PHRASES = [
  // English stale claims
  "only to your Intervals.icu calendar events",
  "calendar events only",
  "Exactly four tools write",
  "four calendar-writing tools",
  "four calendar-write tools",
  // Japanese stale claims
  "カレンダーイベントだけ",
  "「カレンダーイベント」のみ",
  "ちょうど 4 つのツール",
  "カレンダー書き込み 4 ツール",
  "4 つのカレンダー書き込みツール",
] as const;

function readDoc(relPath: string): string {
  return readFileSync(join(repoRoot, relPath), "utf-8");
}

/**
 * Match stale phrases even when wrapped across Markdown lines:
 * - space-collapsed handles wrapped English prose (`calendar\nevents`);
 * - newline-stripped handles wrapped Japanese prose (`カレンダー\nイベントだけ`);
 * - markdown bold/italic stripped catches `**only to your ...**`.
 */
function findStalePhrases(content: string): string[] {
  const plain = content.replace(/[*_]/g, "");
  const spaceNormalized = plain.replace(/\s+/g, " ");
  const newlineStripped = plain.replace(/\r?\n\s*/g, "");
  return STALE_PHRASES.filter(
    (phrase) =>
      content.includes(phrase) ||
      spaceNormalized.includes(phrase) ||
      newlineStripped.includes(phrase),
  );
}

describe("security & README documentation sync guard", () => {
  const writeToolNames = TOOLS.filter((t) => t.writesAccount === true).map(
    (t) => t.name,
  );

  it("registry defines 8 account-writing tools (writesAccount === true)", () => {
    expect(writeToolNames).toHaveLength(8);
  });

  for (const doc of SECURITY_DOCS) {
    it(`${doc} enumerates every writesAccount tool in backticks`, () => {
      const content = readDoc(doc);
      const missing = writeToolNames.filter(
        (name) => !content.includes(`\`${name}\``),
      );
      expect(
        missing,
        `${doc} is missing backticked write tool(s): ${missing.join(", ")}`,
      ).toEqual([]);
    });

    it(`${doc} documents MCP_HOST loopback default (127.0.0.1) and 0.0.0.0 / docker-compose binding`, () => {
      const content = readDoc(doc);
      expect(content).toContain("`MCP_HOST`");
      expect(content).toContain("`127.0.0.1`");
      expect(content).toContain("`MCP_HOST=0.0.0.0`");
      expect(content).toContain("`docker-compose.yml`");
    });
  }

  for (const doc of ALL_SYNCED_DOCS) {
    it(`${doc} contains none of the stale "calendar-only / 4 tools" claims`, () => {
      const content = readDoc(doc);
      expect(findStalePhrases(content), `stale phrase(s) in ${doc}`).toEqual(
        [],
      );
    });
  }

  it("negative control: findStalePhrases catches line-wrapped EN and JA stale claims", () => {
    expect(
      findStalePhrases(
        "writes **only to your Intervals.icu calendar\nevents**, never logs",
      ),
    ).toContain("only to your Intervals.icu calendar events");
    expect(
      findStalePhrases("書き込めるのは **Intervals.icu のカレンダー\nイベントだけ**"),
    ).toContain("カレンダーイベントだけ");
    expect(findStalePhrases("Exactly four tools write to events.")).toContain(
      "Exactly four tools write",
    );
    expect(findStalePhrases("書き込みを行うのは\nちょうど 4 つのツールで")).toContain(
      "ちょうど 4 つのツール",
    );
  });
});
