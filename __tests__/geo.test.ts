// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * geo utils — haversineKm / firstLastFiniteLatLng.
 *
 * Reference points are real: the Ontake summit and the trailhead endpoints Codex
 * read off the live /map tracks during the Phase 0 probe, plus Kiso-Komagatake
 * (the neighbouring peak the geo filter must exclude).
 */
import { describe, it, expect } from "vitest";
import { haversineKm, firstLastFiniteLatLng } from "../src/utils/geo.js";

/** 御嶽山 剣ヶ峰 (Ontake summit). */
const ONTAKE_SUMMIT: [number, number] = [35.8929, 137.4803];
/** Start of i164888325 (2026-07-12, 王滝村) — the Ontake trailhead. */
const ONTAKE_TRAILHEAD: [number, number] = [35.872536, 137.50189];
/** 木曽駒ヶ岳 — a different peak at a similar altitude, ~30km away. */
const KISO_KOMA: [number, number] = [35.7893, 137.8043];

/** 1° of latitude on a sphere of radius 6371.0088km. */
const KM_PER_DEGREE = 111.19;

describe("haversineKm", () => {
  it("同一点は 0", () => {
    expect(haversineKm(35.8929, 137.4803, 35.8929, 137.4803)).toBe(0);
  });

  it("緯度1度 ≈ 111.19km（既知の子午線距離）", () => {
    expect(haversineKm(0, 0, 1, 0)).toBeCloseTo(KM_PER_DEGREE, 1);
    expect(haversineKm(35, 137, 36, 137)).toBeCloseTo(KM_PER_DEGREE, 1);
  });

  it("赤道上の経度1度 ≈ 111.19km", () => {
    expect(haversineKm(0, 0, 0, 1)).toBeCloseTo(KM_PER_DEGREE, 1);
  });

  it("経度1度の距離は緯度とともに cos で縮む（35.9°N ≈ 90km）", () => {
    expect(haversineKm(35.8929, 137.0, 35.8929, 138.0)).toBeCloseTo(
      KM_PER_DEGREE * Math.cos((35.8929 * Math.PI) / 180),
      0,
    );
  });

  it("対称（引数を入れ替えても同じ）", () => {
    const forward = haversineKm(...ONTAKE_SUMMIT, ...KISO_KOMA);
    const backward = haversineKm(...KISO_KOMA, ...ONTAKE_SUMMIT);
    expect(forward).toBeCloseTo(backward, 9);
  });

  it("経度180度跨ぎ: 179.5°E ↔ 179.5°W は 1度ぶん(≈111km)、359度ぶんではない", () => {
    const across = haversineKm(0, 179.5, 0, -179.5);
    expect(across).toBeCloseTo(KM_PER_DEGREE, 1);
    expect(across).toBeLessThan(200);
  });

  it("御嶽山頂 ↔ 王滝口の登山口は約3km", () => {
    const km = haversineKm(...ONTAKE_SUMMIT, ...ONTAKE_TRAILHEAD);
    expect(km).toBeGreaterThan(2.8);
    expect(km).toBeLessThan(3.2);
  });

  it("御嶽山頂 ↔ 木曽駒ヶ岳は約30km（半径10kmの geo フィルタで別峰が落ちる）", () => {
    const km = haversineKm(...ONTAKE_SUMMIT, ...KISO_KOMA);
    expect(km).toBeGreaterThan(25);
    expect(km).toBeLessThan(40);
  });
});

describe("firstLastFiniteLatLng", () => {
  it("通常の軌跡 → 先頭/末尾", () => {
    const track = [ONTAKE_TRAILHEAD, [35.88, 137.51], ONTAKE_SUMMIT];
    expect(firstLastFiniteLatLng(track)).toEqual({
      start: ONTAKE_TRAILHEAD,
      end: ONTAKE_SUMMIT,
    });
  });

  it("先頭・末尾に null がある軌跡 → 内側の有限ペアまで走査する", () => {
    const track = [null, null, ONTAKE_TRAILHEAD, ONTAKE_SUMMIT, null];
    expect(firstLastFiniteLatLng(track)).toEqual({
      start: ONTAKE_TRAILHEAD,
      end: ONTAKE_SUMMIT,
    });
  });

  it("内部の欠損（Garmin PAUSE）は端点に影響しない", () => {
    const track = [ONTAKE_TRAILHEAD, null, [null, null], ONTAKE_SUMMIT];
    expect(firstLastFiniteLatLng(track)).toEqual({
      start: ONTAKE_TRAILHEAD,
      end: ONTAKE_SUMMIT,
    });
  });

  it("有限ペアが1点だけ → start === end", () => {
    expect(firstLastFiniteLatLng([null, ONTAKE_SUMMIT, null])).toEqual({
      start: ONTAKE_SUMMIT,
      end: ONTAKE_SUMMIT,
    });
  });

  it("空配列（屋内 /map の latlngs:[]） → null", () => {
    expect(firstLastFiniteLatLng([])).toBeNull();
  });

  it("null / undefined 入力 → null", () => {
    expect(firstLastFiniteLatLng(null)).toBeNull();
    expect(firstLastFiniteLatLng(undefined)).toBeNull();
  });

  it("全て欠損 → null", () => {
    expect(firstLastFiniteLatLng([null, [null, null], null])).toBeNull();
  });

  it("壊れたエントリ（非数値・範囲外・要素不足）は座標として採用しない", () => {
    expect(firstLastFiniteLatLng([["a", "b"]])).toBeNull();
    expect(firstLastFiniteLatLng([[NaN, 137]])).toBeNull();
    expect(firstLastFiniteLatLng([[200, 137]])).toBeNull(); // 緯度が範囲外
    expect(firstLastFiniteLatLng([[35.9, 999]])).toBeNull(); // 経度が範囲外
    expect(firstLastFiniteLatLng([[35.9]])).toBeNull(); // 要素不足
    expect(firstLastFiniteLatLng([[35.9, 999], ONTAKE_SUMMIT])).toEqual({
      start: ONTAKE_SUMMIT,
      end: ONTAKE_SUMMIT,
    });
  });

  it("原点 [0,0] は有効な座標として扱う（欠損の代用ではない）", () => {
    expect(firstLastFiniteLatLng([[0, 0]])).toEqual({ start: [0, 0], end: [0, 0] });
  });
});
