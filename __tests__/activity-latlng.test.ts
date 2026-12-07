// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Activity start/finish coordinates (v1):
 *   - search_similar_activities geo filter (center_lat/center_lng/radius_km)
 *   - get_activity_detail include_latlng
 *
 * Coordinates come from GET /activity/{id}/map, which the geo filter fans out over
 * the surviving candidates. So the cost invariants are part of the contract and are
 * asserted here: with no geo args (and no include_latlng), /map is never fetched.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import { intervalsClient } from "../src/core/intervals-client.js";
import type { ActivityMap } from "../src/core/types.js";
import {
  searchSimilarActivitiesTool,
  GEO_MAX_CANDIDATES,
  GEO_FETCH_CONCURRENCY,
} from "../src/core/tools/search-similar-activities.js";
import { getActivityDetailTool } from "../src/core/tools/get-activity-detail.js";

/** 御嶽山 剣ヶ峰 — the search center used throughout. */
const ONTAKE_SUMMIT = { lat: 35.8929, lng: 137.4803 };
/** The same summit as a track endpoint. */
const ONTAKE_SUMMIT_POINT: [number, number] = [ONTAKE_SUMMIT.lat, ONTAKE_SUMMIT.lng];
/** Ontake trailhead (王滝口) — ~3km from the summit. */
const ONTAKE_TRAILHEAD: [number, number] = [35.872536, 137.50189];
/** 木曽駒ヶ岳 — ~30km away, similar altitude. The peak the filter must exclude. */
const KISO_KOMA: [number, number] = [35.7893, 137.8043];
/** 乗鞍岳 — ~35km away. Also excluded. */
const NORIKURA: [number, number] = [36.1064, 137.5537];

type Act = Record<string, unknown> & { id: string };

function makeActivity(overrides: Partial<Act> & { id: string }): Act {
  return {
    name: "Run",
    type: "Run",
    start_date_local: "2026-07-12T05:00:00",
    moving_time: 3600,
    distance: 10000,
    ...overrides,
  };
}

/** An out-and-back track: starts and finishes at the same point. */
function track(point: [number, number]): ActivityMap {
  return { bounds: [point, point], latlngs: [point, [point[0] + 0.001, point[1]], point], route: null, weather: null };
}

/** A point-to-point track. */
function trackFromTo(start: [number, number], end: [number, number]): ActivityMap {
  return { bounds: [start, end], latlngs: [start, end], route: null, weather: null };
}

/** What /map returns for an indoor activity (Codex probe: i155544630). */
const INDOOR_MAP: ActivityMap = { bounds: null, latlngs: [], route: null, weather: null };

function mockMaps(maps: Record<string, ActivityMap>) {
  return vi
    .spyOn(intervalsClient, "getActivityMap")
    .mockImplementation(async (activityId: string) => {
      const map = maps[activityId];
      if (!map) throw new Error(`test fixture has no /map for ${activityId}`);
      return map;
    });
}

type SearchResult = {
  query: { filters_applied: string[] };
  total_matched: number;
  activities: Record<string, unknown>[];
};

const search = (args: Record<string, unknown>) =>
  searchSimilarActivitiesTool.handler(args) as Promise<SearchResult>;

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── search_similar_activities: geo filter ───────────────────────────────────

describe("search_similar_activities — geo filter", () => {
  it("半径内の活動だけ残し、別峰(木曽駒/乗鞍)は座標で除外される", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([
      makeActivity({ id: "i1", name: "王滝村" }),
      makeActivity({ id: "i2", name: "木曽町" }),
      makeActivity({ id: "i3", name: "木曽駒ヶ岳" }),
      makeActivity({ id: "i4", name: "乗鞍岳" }),
    ]);
    mockMaps({
      i1: track(ONTAKE_TRAILHEAD),
      i2: track([35.89468, 137.52118]),
      i3: track(KISO_KOMA),
      i4: track(NORIKURA),
    });

    const result = await search({
      oldest: "2018-01-01",
      newest: "2026-07-13",
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
    });

    expect(result.activities.map((a) => a.id)).toEqual(["i1", "i2"]);
    expect(result.total_matched).toBe(2);
  });

  it("start だけが半径内 / end だけが半径内 → どちらも match（start OR end）", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([
      makeActivity({ id: "start-in" }),
      makeActivity({ id: "end-in" }),
      makeActivity({ id: "neither" }),
    ]);
    mockMaps({
      "start-in": trackFromTo(ONTAKE_TRAILHEAD, KISO_KOMA),
      "end-in": trackFromTo(KISO_KOMA, ONTAKE_TRAILHEAD),
      neither: trackFromTo(KISO_KOMA, NORIKURA),
    });

    const result = await search({
      oldest: "2018-01-01",
      newest: "2026-07-13",
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
    });

    expect(result.activities.map((a) => a.id).sort()).toEqual(["end-in", "start-in"]);
  });

  it("match 行に start_latlng / end_latlng が載る", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([makeActivity({ id: "i1" })]);
    mockMaps({ i1: trackFromTo(ONTAKE_TRAILHEAD, ONTAKE_TRAILHEAD) });

    const result = await search({
      oldest: "2026-07-01",
      newest: "2026-07-13",
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
    });

    expect(result.activities[0].start_latlng).toEqual(ONTAKE_TRAILHEAD);
    expect(result.activities[0].end_latlng).toEqual(ONTAKE_TRAILHEAD);
  });

  it("座標欠損（屋内/VirtualRun）は geo 指定時に除外される", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([
      makeActivity({ id: "outdoor" }),
      makeActivity({ id: "indoor", type: "VirtualRun" }),
    ]);
    mockMaps({ outdoor: track(ONTAKE_TRAILHEAD), indoor: INDOOR_MAP });

    const result = await search({
      oldest: "2026-07-01",
      newest: "2026-07-13",
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
    });

    expect(result.activities.map((a) => a.id)).toEqual(["outdoor"]);
  });

  it("filters_applied に geo 条件が載る", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([makeActivity({ id: "i1" })]);
    mockMaps({ i1: track(ONTAKE_TRAILHEAD) });

    const result = await search({
      oldest: "2026-07-01",
      newest: "2026-07-13",
      center_lat: 35.8929,
      center_lng: 137.4803,
      radius_km: 5,
    });

    expect(result.query.filters_applied).toContain("within 5km of (35.8929,137.4803)");
  });

  it("既存フィルタと併用でき、geo fetch は絞り込み後の候補にだけ走る", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([
      makeActivity({ id: "run", type: "Run", distance: 20000 }),
      makeActivity({ id: "ride", type: "Ride", distance: 20000 }),
      makeActivity({ id: "short-run", type: "Run", distance: 3000 }),
    ]);
    const maps = mockMaps({ run: track(ONTAKE_TRAILHEAD) });

    const result = await search({
      oldest: "2026-07-01",
      newest: "2026-07-13",
      type: "Run",
      distance_min_km: 10,
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
    });

    expect(result.activities.map((a) => a.id)).toEqual(["run"]);
    // Ride と短距離 Run は cheap フィルタで落ちる → /map を引かない
    expect(maps).toHaveBeenCalledTimes(1);
    expect(maps).toHaveBeenCalledWith("run", undefined, expect.anything());
  });

  it(`候補が ${GEO_MAX_CANDIDATES} 件を超えたら fetch せずエラー（暴発防止）`, async () => {
    const many = Array.from({ length: GEO_MAX_CANDIDATES + 1 }, (_, i) =>
      makeActivity({ id: `i${i}` }),
    );
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue(many);
    const maps = vi.spyOn(intervalsClient, "getActivityMap");

    await expect(
      search({
        oldest: "2018-01-01",
        newest: "2026-07-13",
        center_lat: ONTAKE_SUMMIT.lat,
        center_lng: ONTAKE_SUMMIT.lng,
        radius_km: 10,
      }),
    ).rejects.toThrow(/61 activities, over the limit of 60/);

    expect(maps).not.toHaveBeenCalled();
  });

  it(`候補がちょうど ${GEO_MAX_CANDIDATES} 件なら通る（境界は inclusive）`, async () => {
    const acts = Array.from({ length: GEO_MAX_CANDIDATES }, (_, i) => makeActivity({ id: `i${i}` }));
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue(acts);
    mockMaps(Object.fromEntries(acts.map((a) => [a.id, track(ONTAKE_TRAILHEAD)])));

    const result = await search({
      oldest: "2018-01-01",
      newest: "2026-07-13",
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
      limit: 100,
    });

    expect(result.total_matched).toBe(GEO_MAX_CANDIDATES);
  });

  it("geo 引数は all-or-none（部分指定はエラー、/map は引かない）", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([makeActivity({ id: "i1" })]);
    const maps = vi.spyOn(intervalsClient, "getActivityMap");
    const base = { oldest: "2026-07-01", newest: "2026-07-13" };

    await expect(search({ ...base, center_lat: 35.9 })).rejects.toThrow(/must be given together/);
    await expect(search({ ...base, center_lng: 137.5 })).rejects.toThrow(/must be given together/);
    await expect(search({ ...base, radius_km: 10 })).rejects.toThrow(/must be given together/);
    await expect(search({ ...base, center_lat: 35.9, radius_km: 10 })).rejects.toThrow(
      /must be given together/,
    );

    expect(maps).not.toHaveBeenCalled();
  });

  it(`/map の同時 fetch は ${GEO_FETCH_CONCURRENCY} 本までに制限される`, async () => {
    const acts = Array.from({ length: 20 }, (_, i) => makeActivity({ id: `i${i}` }));
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue(acts);

    let inFlight = 0;
    let maxInFlight = 0;
    vi.spyOn(intervalsClient, "getActivityMap").mockImplementation(async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return track(ONTAKE_TRAILHEAD);
    });

    await search({
      oldest: "2026-07-01",
      newest: "2026-07-13",
      center_lat: ONTAKE_SUMMIT.lat,
      center_lng: ONTAKE_SUMMIT.lng,
      radius_km: 10,
    });

    expect(maxInFlight).toBeLessThanOrEqual(GEO_FETCH_CONCURRENCY);
    expect(maxInFlight).toBeGreaterThan(1); // 直列でもない
  });
});

// ─── cost / output invariance without geo ────────────────────────────────────

describe("search_similar_activities — geo 未指定時は不変", () => {
  it("/map を一切引かず、座標フィールドも出さない", async () => {
    vi.spyOn(intervalsClient, "getActivities").mockResolvedValue([
      makeActivity({ id: "i1", icu_training_load: 50 }),
    ]);
    const maps = vi.spyOn(intervalsClient, "getActivityMap");

    const result = await search({ oldest: "2026-07-01", newest: "2026-07-13" });

    expect(maps).not.toHaveBeenCalled();
    expect(result.activities).toHaveLength(1);
    expect(result.activities[0]).not.toHaveProperty("start_latlng");
    expect(result.activities[0]).not.toHaveProperty("end_latlng");
    expect(result.query.filters_applied).toEqual([]);
    // 既存の投影キーは不変
    expect(Object.keys(result.activities[0])).toEqual([
      "id",
      "date",
      "name",
      "type",
      "distance_km",
      "duration_min",
      "elevation_gain_m",
      "rss",
      "lbss",
      "ilr",
      "avg_hr",
      "avg_power",
      "pace_per_km",
      "decoupling",
      "efficiency_factor",
      "avg_feels_like",
      "avg_weather_temp",
      "avg_wind_speed",
    ]);
  });
});

// ─── get_activity_detail: include_latlng ─────────────────────────────────────

describe("get_activity_detail — include_latlng", () => {
  const detail = (args: Record<string, unknown>) =>
    getActivityDetailTool.handler(args) as Promise<Record<string, unknown>>;

  it("未指定なら現状不変（/map の追加 fetch なし・生パススルー）", async () => {
    const raw = { id: "i1", name: "王滝村", icu_training_load: 120 };
    vi.spyOn(intervalsClient, "getActivityDetail").mockResolvedValue(raw);
    const maps = vi.spyOn(intervalsClient, "getActivityMap");

    const result = await detail({ activity_id: "i1" });

    expect(result).toBe(raw);
    expect(maps).not.toHaveBeenCalled();
  });

  it("include_latlng=false でも fetch しない", async () => {
    vi.spyOn(intervalsClient, "getActivityDetail").mockResolvedValue({ id: "i1" });
    const maps = vi.spyOn(intervalsClient, "getActivityMap");

    await detail({ activity_id: "i1", include_latlng: false });

    expect(maps).not.toHaveBeenCalled();
  });

  it("include_latlng=true で start_latlng / end_latlng が付加される", async () => {
    vi.spyOn(intervalsClient, "getActivityDetail").mockResolvedValue({ id: "i1", name: "王滝村" });
    mockMaps({ i1: trackFromTo(ONTAKE_TRAILHEAD, ONTAKE_SUMMIT_POINT) });

    const result = await detail({ activity_id: "i1", include_latlng: true });

    expect(result.start_latlng).toEqual(ONTAKE_TRAILHEAD);
    expect(result.end_latlng).toEqual(ONTAKE_SUMMIT_POINT);
    expect(result.name).toBe("王滝村"); // 既存フィールドは温存
  });

  it("屋内アクティビティは start_latlng / end_latlng とも null", async () => {
    vi.spyOn(intervalsClient, "getActivityDetail").mockResolvedValue({
      id: "i2",
      type: "VirtualRun",
    });
    mockMaps({ i2: INDOOR_MAP });

    const result = await detail({ activity_id: "i2", include_latlng: true });

    expect(result.start_latlng).toBeNull();
    expect(result.end_latlng).toBeNull();
  });
});
