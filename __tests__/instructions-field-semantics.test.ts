// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Server instructions must carry the energy / HR-recovery field semantics.
 *
 * Driver: a consumer coalesced `icu_joules` null to 0 (`or 0`) and produced an
 * inflated energy-availability figure. The fields themselves are unchanged raw
 * passthrough — the fix is that their meaning is readable from the server's own
 * self-description, so this test guards the self-description, not any behaviour.
 */
import { describe, it, expect } from "vitest";
import { buildServerInstructions } from "../src/instructions.js";
import { getActivitiesTool } from "../src/core/tools/get-activities.js";
import { getActivityDetailTool } from "../src/core/tools/get-activity-detail.js";

const instructions = buildServerInstructions("Asia/Tokyo", "StrydLBSSv2");

describe("server instructions — field semantics section", () => {
  it("セクション見出しがある", () => {
    expect(instructions).toContain("## Field semantics: energy & HR recovery");
  });

  it("null ≠ 0 の一般則と ?? 0 の明示的禁止を含む", () => {
    expect(instructions).toContain("null is not zero");
    expect(instructions).toContain("?? 0");
  });

  it("3 フィールドすべてに言及する", () => {
    for (const field of ["icu_joules", "calories", "icu_hrr"]) {
      expect(instructions).toContain(field);
    }
  });

  it("icu_joules は Stryd 装着の proxy であり種別分岐での補完は誤り、と書いてある", () => {
    expect(instructions).toMatch(/icu_joules[\s\S]*Stryd/);
    expect(instructions).toContain("do not impute it by branching on type");
  });

  it("calories は device 供給値でカバレッジが広いと書いてある", () => {
    expect(instructions).toMatch(/calories[\s\S]*Garmin/);
    expect(instructions).toContain("wider-coverage energy field");
  });

  it("icu_hrr の打ち切り・3 義 null・Apple 別量を書いてある", () => {
    expect(instructions).toContain("CENSORED");
    expect(instructions).toContain("heartRateRecoveryOneMinute");
    expect(instructions).toMatch(/\(i\) censored poor recovery/);
  });

  it("icu_hrr の eligible 条件（trigger HR）を落としていない", () => {
    expect(instructions).toContain("trigger HR");
  });

  it("null 除外による上方バイアスを断定せず条件付きで書く", () => {
    expect(instructions).toContain("can bias the observed series upward");
    expect(instructions).toContain("cannot be determined from a null alone");
  });

  it("数値主張は observed と限定してある", () => {
    expect(instructions).toContain("observed on this athlete's history");
    expect(instructions).toContain("~99.4% non-null observed");
  });
});

describe("tool descriptions — pointer to the section", () => {
  const fieldsDescription =
    (getActivitiesTool.schema.fields as { description?: string }).description ?? "";

  it("get_activities の fields describe が full 限定と instructions を指す", () => {
    expect(fieldsDescription).toContain("icu_joules");
    expect(fieldsDescription).toContain("Field semantics: energy & HR recovery");
  });

  it("get_activity_detail の description が instructions を指す", () => {
    expect(getActivityDetailTool.description).toContain(
      "Field semantics: energy & HR recovery",
    );
  });

  // null ≠ 0 は energy 限定の規則。icu_hrr の null は 10bpm 未満の打ち切りを含む
  // ため「zero ではない」と断定できない（codex NOT PASS 指摘 1）。
  it("null ≠ 0 を icu_hrr へ一般化しない", () => {
    for (const text of [fieldsDescription, getActivityDetailTool.description ?? ""]) {
      expect(text).toContain("energy-field null is not zero");
      expect(text).toContain("icu_hrr null is censored/ambiguous");
      expect(text).not.toMatch(/their null never means zero/);
    }
  });
});

describe("server instructions — methodology notes (temperature & cardiac decoupling)", () => {
  it("documents device average_temp body/foot-heat bias vs Open-Meteo ambient fields", () => {
    expect(instructions).toContain("## Methodology notes: temperature & cardiac decoupling");
    expect(instructions).toContain("average_temp");
    expect(instructions).toMatch(/foot-mounted[\s\S]*several °C above ambient/);
    expect(instructions).toContain("average_weather_temp");
    expect(instructions).toContain("average_feels_like");
    expect(instructions).toMatch(/relative[\s\S]*comparison/);
  });

  it("documents that halves-based cardiac decoupling is for steady runs and meaningless on structured intervals", () => {
    expect(instructions).toContain("cardiac_decoupling_pct");
    expect(instructions).toContain("cardiac_decoupling_power_pct");
    expect(instructions).toContain("steady continuous runs");
    expect(instructions).toContain("meaningless on structured interval workouts");
    expect(instructions).toMatch(/warmup[\s\S]*cooldown[\s\S]*H1\/H2 EF/);
    expect(instructions).toContain("inspect block splits");
  });
});
