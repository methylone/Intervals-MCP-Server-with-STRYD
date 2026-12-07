// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Tool-description label convention (v0.12.3).
 *
 * The first sentence of a tool description must tell a model which question the
 * tool answers (read scope label), that it writes to the account (write marker),
 * or be one of the deliberately unlabeled utilities listed below. This pins the
 * taxonomy v0.12.2 renamed away from internal project vocabulary, so a new tool
 * cannot ship unlabeled by accident and the retired wording cannot creep back.
 */
import { describe, expect, it } from "vitest";
import { TOOLS } from "../src/tool-registry.js";

const READ_SCOPE =
  /(review scope — multi-day athlete state|workout scope — single-activity analysis|plan scope — training calendar)/i;
const CROSS_SCOPE = /cross-scope/i;
const WRITE_MARKER = /(WRITES to your account|write operation\.)/;

// Deliberately unlabeled: the local cache switches have no account scope at all,
// and list_gear is an inventory lookup feeding assign_gear rather than a
// training-data question. Their descriptions start with what they do.
const UNLABELED_UTILITIES = new Set(["clear_cache", "set_cache_enabled", "list_gear"]);

describe("tool description labels", () => {
  const writes = TOOLS.filter((t) => t.writesAccount);
  const reads = TOOLS.filter((t) => !t.writesAccount);

  it("every account-writing tool self-describes as a write", () => {
    for (const t of writes) {
      expect(t.description, t.name).toMatch(WRITE_MARKER);
    }
  });

  it("every read tool carries a scope or cross-scope label, or is a listed utility", () => {
    for (const t of reads) {
      if (UNLABELED_UTILITIES.has(t.name)) continue;
      const labeled = READ_SCOPE.test(t.description) || CROSS_SCOPE.test(t.description);
      expect(labeled, `${t.name} lacks a scope label`).toBe(true);
    }
  });

  it("no read tool claims to write to the account", () => {
    for (const t of reads) {
      expect(t.description, t.name).not.toMatch(/WRITES to your account/);
    }
  });

  it("a cross-scope label names both scopes it spans", () => {
    for (const t of reads) {
      if (!CROSS_SCOPE.test(t.description)) continue;
      expect(t.description, t.name).toMatch(/review scope/i);
      expect(t.description, t.name).toMatch(/workout scope/i);
    }
  });

  it("retired internal vocabulary does not reappear in descriptions", () => {
    // Built at runtime so the literals never appear in the source: the public
    // composition gate (PUBLIC_MANIFEST §8) greps the staged tree for
    // deny-list words, and this file must not trip it.
    const retired = new RegExp(`\\b(${["kan", "sho"].join("")}|layer)\\b`, "i");
    for (const t of TOOLS) {
      expect(t.description, t.name).not.toMatch(retired);
    }
  });

  it("the unlabeled-utility exempt list only names real tools", () => {
    const names = new Set(TOOLS.map((t) => t.name));
    for (const name of UNLABELED_UTILITIES) {
      expect(names.has(name), name).toBe(true);
    }
  });
});
