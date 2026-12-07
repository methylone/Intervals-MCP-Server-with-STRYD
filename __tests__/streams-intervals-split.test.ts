// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Structured-interval block splitting (`split_method: "intervals"`) end-to-end tests.
 *
 * Verifies:
 *  - Stage 1 requests `GET /activity/{id}?intervals=true` only when `split_method === "intervals"`
 *    (zero extra API calls, non-interval split methods keep plain `GET /activity/{id}`).
 *  - Omitted `warmup_exclude_sec` defaults to `0` for `"intervals"` (preserving warmup + early reps)
 *    and `600` for continuous-run split methods, while honoring explicit overrides on both.
 *  - Per-block `interval_type`, `group_id`, `elapsed_sec`, and within-block decoupling are emitted
 *    only for `split_method === "intervals"`.
 *  - Standing-rest intervals (0 moving samples after `buildValidMask`) produce safe `null`/`0` values
 *    with zero `NaN` or `Infinity`.
 *  - Empty/missing `icu_intervals` and unstructured single `RECOVERY` blocks throw a clear error
 *    advising `"auto"` or `"km"`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getStreamsSummaryTool } from "../src/core/tools/get-streams-summary.js";
import { runToolDef } from "../src/adapters/cli.js";
import { setCacheEnabled } from "../src/core/cache.js";

type Stream = { type: string; data: (number | null)[] };

function stubFetchWithCapture(streams: Stream[], detail: Record<string, unknown>) {
  const requestedUrls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string | URL | Request) => {
      const u = String(url);
      requestedUrls.push(u);
      const body = u.includes("/streams") ? streams : detail;
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }),
  );
  return requestedUrls;
}

beforeEach(() => setCacheEnabled(false));
afterEach(() => {
  setCacheEnabled(true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Synthetic 2x300s structured workout (total 1200s = 20 min, 1 Hz):
 *  - [0..300):    RECOVERY warmup (300s, vel=2.8, watts=200, hr=130)
 *  - [300..600):  WORK rep 1      (300s, vel=4.0, watts=300, hr=160 steady)
 *  - [600..720):  RECOVERY jog    (120s, vel=2.5, watts=180, hr=145)
 *  - [720..1020): WORK rep 2      (300s, vel=4.0, watts=300, hr=160 first half -> 170 second half)
 *  - [1020..1200): RECOVERY cool  (180s, vel=2.7, watts=190, hr=135)
 */
function buildStructuredWorkoutFixture() {
  const n = 1200;
  const time: number[] = [];
  const velocity: number[] = [];
  const distance: number[] = [];
  const hr: number[] = [];
  const watts: number[] = [];
  const cadence: number[] = [];

  let cumDist = 0;
  for (let i = 0; i < n; i++) {
    time.push(i);
    let v: number;
    let w: number;
    let h: number;
    if (i < 300) {
      v = 2.8;
      w = 200;
      h = 130;
    } else if (i < 600) {
      v = 4.0;
      w = 300;
      h = 160;
    } else if (i < 720) {
      v = 2.5;
      w = 180;
      h = 145;
    } else if (i < 1020) {
      v = 4.0;
      w = 300;
      h = i < 870 ? 160 : 170; // HR drift in second half of Work 2
    } else {
      v = 2.7;
      w = 190;
      h = 135;
    }
    if (i > 0) cumDist += v;
    velocity.push(v);
    distance.push(cumDist);
    hr.push(h);
    watts.push(w);
    cadence.push(88);
  }

  const streams: Stream[] = [
    { type: "time", data: time },
    { type: "velocity_smooth", data: velocity },
    { type: "distance", data: distance },
    { type: "fixed_heartrate", data: hr },
    { type: "fixed_watts", data: watts },
    { type: "cadence", data: cadence },
  ];

  const detail = {
    name: "Synthetic 2x5min Threshold",
    has_weather: false,
    icu_intervals: [
      { start_index: 0, end_index: 300, type: "RECOVERY", label: null, group_id: null },
      { start_index: 300, end_index: 600, type: "WORK", label: null, group_id: "300s@300w" },
      { start_index: 600, end_index: 720, type: "RECOVERY", label: null, group_id: null },
      { start_index: 720, end_index: 1020, type: "WORK", label: null, group_id: "300s@300w" },
      { start_index: 1020, end_index: 1200, type: "RECOVERY", label: null, group_id: null },
    ],
  };

  return { streams, detail };
}

describe("get_activity_streams_summary — split_method='intervals'", () => {
  it("requests ?intervals=true ONLY when split_method='intervals' (zero extra API calls)", async () => {
    const { streams, detail } = buildStructuredWorkoutFixture();

    // 1. split_method="intervals" -> ?intervals=true on GET /activity/{id}
    const urlsIntervals = stubFetchWithCapture(streams, detail);
    await runToolDef(
      getStreamsSummaryTool,
      { activity_id: "i100001", split_method: "intervals" },
      { raw: true },
    );
    expect(urlsIntervals).toHaveLength(2);
    const detailUrlIntervals = urlsIntervals.find((u) => !u.includes("/streams"));
    expect(detailUrlIntervals).toBeDefined();
    expect(detailUrlIntervals).toContain("intervals=true");

    // 2. split_method="halves" -> plain GET /activity/{id} without ?intervals=true
    const urlsHalves = stubFetchWithCapture(streams, detail);
    await runToolDef(
      getStreamsSummaryTool,
      { activity_id: "i100001", split_method: "halves" },
      { raw: true },
    );
    expect(urlsHalves).toHaveLength(2);
    const detailUrlHalves = urlsHalves.find((u) => !u.includes("/streams"));
    expect(detailUrlHalves).toBeDefined();
    expect(detailUrlHalves).not.toContain("intervals=true");
  });

  it("defaults warmup_exclude_sec to 0 for 'intervals' and 600 for other split methods, honoring explicit overrides", async () => {
    const { streams, detail } = buildStructuredWorkoutFixture();

    // Default for "intervals" (via Zod parseAsync in runToolDef) -> warmup_excluded_sec === 0
    stubFetchWithCapture(streams, detail);
    const intervalsOut = JSON.parse(
      await runToolDef(
        getStreamsSummaryTool,
        { activity_id: "i100001", split_method: "intervals" },
        { raw: true },
      ),
    );
    expect(intervalsOut.data_quality.warmup_excluded_sec).toBe(0);
    // Warmup block [0..299] and Work 1 [300..599] are both preserved in full
    expect(intervalsOut.splits[0].duration_sec).toBe(299);
    expect(intervalsOut.splits[1].duration_sec).toBe(299);

    // Default for "auto" (omitted split_method & omitted warmup_exclude_sec) -> 600
    stubFetchWithCapture(streams, detail);
    const autoOut = JSON.parse(
      await runToolDef(getStreamsSummaryTool, { activity_id: "i100001" }, { raw: true }),
    );
    expect(autoOut.data_quality.warmup_excluded_sec).toBe(600);

    // Explicit override on "intervals": warmup_exclude_sec=300 excludes the warmup block
    stubFetchWithCapture(streams, detail);
    const explicitIntervalsOut = JSON.parse(
      await runToolDef(
        getStreamsSummaryTool,
        { activity_id: "i100001", split_method: "intervals", warmup_exclude_sec: 300 },
        { raw: true },
      ),
    );
    expect(explicitIntervalsOut.data_quality.warmup_excluded_sec).toBe(300);
    expect(explicitIntervalsOut.splits[0].duration_sec).toBe(0);
    expect(explicitIntervalsOut.splits[1].duration_sec).toBe(299);

    // Explicit override warmup_exclude_sec=0 on "halves" is preserved (0 ?? 600 === 0)
    stubFetchWithCapture(streams, detail);
    const parsedHalvesZero = await z
      .object(getStreamsSummaryTool.schema)
      .parseAsync({ activity_id: "i100001", split_method: "halves", warmup_exclude_sec: 0 });
    const halvesZeroOut = (await getStreamsSummaryTool.handler(parsedHalvesZero)) as {
      data_quality: { warmup_excluded_sec: number };
    };
    expect(halvesZeroOut.data_quality.warmup_excluded_sec).toBe(0);
  });

  it("splits structured workout into exact WORK/RECOVERY blocks with metadata and within-block decoupling", async () => {
    const { streams, detail } = buildStructuredWorkoutFixture();
    stubFetchWithCapture(streams, detail);

    const out = JSON.parse(
      await runToolDef(
        getStreamsSummaryTool,
        { activity_id: "i100001", split_method: "intervals" },
        { raw: true },
      ),
    );

    expect(out.split_method).toBe("intervals");
    expect(out.splits).toHaveLength(5);

    expect(out.splits.map((s: { label: string }) => s.label)).toEqual([
      "Recovery 1",
      "Work 1",
      "Recovery 2",
      "Work 2",
      "Recovery 3",
    ]);
    expect(out.splits.map((s: { interval_type: string }) => s.interval_type)).toEqual([
      "RECOVERY",
      "WORK",
      "RECOVERY",
      "WORK",
      "RECOVERY",
    ]);
    expect(out.splits.map((s: { group_id: string | null }) => s.group_id)).toEqual([
      null,
      "300s@300w",
      null,
      "300s@300w",
      null,
    ]);

    // Short 120s jog recovery [600..719] is isolated cleanly instead of absorbed into adjacent splits
    const shortJog = out.splits[2];
    expect(shortJog.elapsed_sec).toBe(119);
    expect(shortJog.duration_sec).toBe(119);
    expect(shortJog.avg_power).toBe(180);
    expect(shortJog.avg_hr).toBe(145);

    // Work 1: steady HR=160, watts=300 -> within-block decoupling ~ 0%
    const work1 = out.splits[1];
    expect(work1.avg_power).toBe(300);
    expect(work1.avg_hr).toBe(160);
    expect(work1.decoupling_pct).toBeCloseTo(0, 2);
    expect(work1.decoupling_power_pct).toBeCloseTo(0, 2);

    // Work 2: HR drifts 160 -> 170 at constant watts=300 -> positive within-block decoupling
    const work2 = out.splits[3];
    expect(work2.avg_power).toBe(300);
    expect(work2.avg_hr).toBe(165);
    expect(work2.decoupling_pct).toBeGreaterThan(5);
    expect(work2.decoupling_power_pct).toBeGreaterThan(5);

    // Non-interval split methods do NOT include interval-only keys
    stubFetchWithCapture(streams, detail);
    const halvesOut = JSON.parse(
      await runToolDef(
        getStreamsSummaryTool,
        { activity_id: "i100001", split_method: "halves" },
        { raw: true },
      ),
    );
    for (const sp of halvesOut.splits) {
      expect(sp).not.toHaveProperty("interval_type");
      expect(sp).not.toHaveProperty("group_id");
      expect(sp).not.toHaveProperty("elapsed_sec");
      expect(sp).not.toHaveProperty("decoupling_pct");
      expect(sp).not.toHaveProperty("decoupling_power_pct");
    }
  });

  it("handles a standing-rest interval (0 moving samples) safely without NaN or Infinity", async () => {
    // 180s workout: 60s WORK (vel=4.0), 60s standing RECOVERY (vel=0.0), 60s WORK (vel=4.0)
    const n = 180;
    const time = Array.from({ length: n }, (_, i) => i);
    const velocity = time.map((i) => (i >= 60 && i < 120 ? 0.0 : 4.0));
    let d = 0;
    const distance = velocity.map((v, i) => {
      if (i > 0) d += v;
      return d;
    });
    const hr = time.map((i) => (i >= 60 && i < 120 ? 120 : 165));

    const streams: Stream[] = [
      { type: "time", data: time },
      { type: "velocity_smooth", data: velocity },
      { type: "distance", data: distance },
      { type: "fixed_heartrate", data: hr },
    ];
    const detail = {
      name: "Standing Rest Test",
      has_weather: false,
      icu_intervals: [
        { start_index: 0, end_index: 60, type: "WORK", label: "Rep 1", group_id: null },
        { start_index: 60, end_index: 120, type: "RECOVERY", label: "Standing Rest", group_id: null },
        { start_index: 120, end_index: 180, type: "WORK", label: "Rep 2", group_id: null },
      ],
    };

    stubFetchWithCapture(streams, detail);
    const rawResult = (await getStreamsSummaryTool.handler({
      activity_id: "i100002",
      split_method: "intervals",
      post_stop_buffer_sec: 10,
    })) as {
      splits: Array<Record<string, unknown>>;
      data_quality: { stop_segments_excluded: number };
    };

    expect(rawResult.data_quality.stop_segments_excluded).toBe(1);
    const restSplit = rawResult.splits[1];
    expect(restSplit.label).toBe("Standing Rest");
    expect(restSplit.interval_type).toBe("RECOVERY");
    expect(restSplit.elapsed_sec).toBe(59);
    expect(restSplit.duration_sec).toBe(0);
    expect(restSplit.avg_hr).toBeNull();
    expect(restSplit.avg_pace_sec_per_km).toBeNull();
    expect(restSplit.ef_pace).toBeNull();
    expect(restSplit.decoupling_pct).toBeNull();

    // Ensure no NaN or Infinity lurks anywhere in the object tree
    const checkFinite = (val: unknown): void => {
      if (typeof val === "number") {
        expect(Number.isFinite(val)).toBe(true);
      } else if (Array.isArray(val)) {
        val.forEach(checkFinite);
      } else if (val && typeof val === "object") {
        Object.values(val).forEach(checkFinite);
      }
    };
    checkFinite(rawResult);
  });

  it("throws a clear error suggesting 'auto' or 'km' when icu_intervals is absent/empty or an unstructured single block", async () => {
    const { streams } = buildStructuredWorkoutFixture();

    // Missing icu_intervals
    stubFetchWithCapture(streams, { name: "Plain Run", has_weather: false });
    await expect(
      runToolDef(
        getStreamsSummaryTool,
        { activity_id: "i100003", split_method: "intervals" },
        { raw: true },
      ),
    ).rejects.toThrow(/No structured intervals detected.*auto.*km/);

    // Single whole-run RECOVERY block (what ?intervals=true returns on an unstructured steady run)
    stubFetchWithCapture(streams, {
      name: "Easy Run",
      has_weather: false,
      icu_intervals: [{ start_index: 0, end_index: 1200, type: "RECOVERY", label: null }],
    });
    await expect(
      runToolDef(
        getStreamsSummaryTool,
        { activity_id: "i100004", split_method: "intervals" },
        { raw: true },
      ),
    ).rejects.toThrow(/No structured intervals detected.*auto.*km/);
  });
});
