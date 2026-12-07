[English](hrv4training-intervals-icu-setup-log.md) | 日本語

# HRV4Training ↔ Intervals.icu 連携セットアップログ（まとめ）

## 目的

- **朝の定点測定（HRV4Training）** のデータを Intervals.icu に取り込む
- Garmin の 24/7 データと指標が重複・混在しないよう役割を整理する
- ウルトラレース向けの週次サマリーに活用できる構成にする

---

## 前提（使用しているデータソース）

- **Garmin Watch**（24/7 装着）
  - RHR / HRV / 睡眠（Sleep Time・Sleep Score）
- **HRV4Training**（朝の定点測定）
  - RHR / HRV / 主観指標
- **Sleep Cycle / Apple Health**（検討対象）
  - 睡眠分析用途

---

## 結論（データの役割分担）

| ソース | 取り込むデータ | 備考 |
| --- | --- | --- |
| **Garmin（24/7 装着）** | Sleep Time、Sleep Score（取得できる場合） | 睡眠データ専用 |
| **HRV4Training（朝の定点測定）** | RHR、HRV（rMSSD、必要に応じて SDNN）、Motivation、Mood、Soreness、Fatigue | 朝の体調・回復指標専用 |
| **Garmin / Strava（ワークアウト）** | アクティビティ本体（ラン、バイクなど） | 従来連携を継続（HRV4Training 経由では入れない） |

---

## 1. 取り込み方法の確認（調査フェーズ）

### 確認したこと

- HRV4Training → Intervals.icu の連携は **Dropbox 経由** で行う
- Intervals.icu 側では **Wellness データ** として取り込まれる（ワークアウト本体ではない）
- Garmin の Wellness データ（RHR / HRV など）と混在しやすいため、事前の運用設計が必要

### 補足

- Dropbox 無料プラン（Basic、容量 **2GB**）で HRV4Training の CSV 用途には十分

---

## 2. HRV4Training の Dropbox 連携（最初のつまずきポイント）

### 症状

- HRV4Training アプリ内で Dropbox 連携を行っても、同期されない・チェックが外れてしまう
- Dropbox 側にファイルが表示されない

### 原因

- **「Dropbox 連携」= 認証のみ**
- **「データ送信」= Export 操作（別操作）**
- 常時自動同期ではなく、**HRV4Training 側で `Export Data > Dropbox` を実行する必要がある**

### 対処手順

1. HRV4Training の Dropbox 連携設定を再確認する
2. 必要に応じて Dropbox からログアウトし、再ログインする
3. **`Export Data > Dropbox`** を実行する
4. Dropbox 内（通常は `Apps/HRV4Training`）に CSV が出力されたことを確認する

### メモ

- **Dropbox フォルダの手動作成は通常不要**
- アプリフォルダ方式（App folder）のため、`Apps/HRV4Training` は自動生成される

---

## 3. Intervals.icu 側の設定（Dropbox / HRV4Training ファイル）

### 手順

1. Intervals.icu の **Dropbox 設定** を開く
2. **HRV4Training ファイルのインポート設定** を追加する
3. 対象の CSV ファイルを指定して取り込みを開始する

### つまずきやすい点

- `First day to import` の日付が新しすぎると、過去データが取り込まれない場合がある
- 必要に応じて開始日を見直す

---

## 4. HRV4Training から取り込むメトリクスの選択

### 設定箇所

- Intervals.icu の Dropbox 設定内にある HRV4Training ファイル設定ダイアログで、**項目一覧右側の鉛筆アイコン（✏️）** をクリックする

### 採用した項目（ON）

- ✅ RHR
- ✅ HRV（rMSSD 中心）
- ✅ Motivation
- ✅ Mood
- ✅ Soreness
- ✅ Fatigue

### 非採用・保留項目（OFF、混在回避のため）

- ❌ Sleep Time（Garmin 側を使用）
- ❌ Sleep Quality（Garmin 側を優先）
- 必要に応じて OFF にする項目:
  - ❌ SDNN
  - ❌ VO2max
  - ❌ その他の主観項目

---

## 5. Garmin 由来の RHR / HRV が混在した問題への対処

### 症状

- HRV4Training の RHR / HRV を取り込んだ際、**Garmin 由来の RHR / HRV がすでに混在**していた

### 対処手順

1. **Intervals.icu 側で Garmin Wellness の取り込みを OFF にする**
   - 先に止めておかないと、値を削除しても再同期で戻ってしまう
2. **Wellness CSV をダウンロードする**
3. CSV を編集し、削除したい Garmin 由来のセルに **`-1`** を入力する
   - 対象列の例: `hrv`、`resting_hr`
   - ※空欄のままでは削除扱いにならない
4. **編集した CSV を再アップロードする**
5. 必要に応じて HRV4Training 側のデータを再 Export / 再読み込みする

### 結果

- Garmin 由来の RHR / HRV をきれいに削除できた
- HRV4Training の朝定点データに統一できた

---

## 6. HRV4Training の Strava 連携はワークアウトを重複送信するか？

### 懸念

- HRV4Training が Strava と連携しているため、そのワークアウトデータが Intervals.icu に重複混入しないか

### 結論

- **基本的に問題なし**
- HRV4Training → Dropbox → Intervals.icu は **Wellness データの取り込み経路** であり、**ワークアウト本体は取り込まれない**（RHR / HRV / 主観指標などの体調データのみ）
- ワークアウト同期は引き続き Garmin / Strava で管理し、HRV4Training は朝の体調データ専用として運用できる

---

## 7. 睡眠データのソース設計（Garmin vs Sleep Cycle）

### 検討内容

- Sleep Cycle を使いたい場合、Apple Health 経由で Intervals.icu に連携するルート（HealthFit / Health Sync / BreakAway など）も存在する
- ただし構成が複雑になり、Sleep Quality の扱いもやや不安定になりやすい

### 最終判断

- **Intervals.icu に取り込む睡眠データは Garmin を採用**
  - 24/7 装着を前提とすれば最もシンプル
  - Garmin → Intervals.icu の直接連携で完結する
- **Sleep Cycle は個人の見返し・補助的な分析用途として継続利用**

---

## 最終構成（運用イメージ）

### Intervals.icu に取り込むデータ

- **Garmin（Wellness）**: Sleep Time、Sleep Score（取得できる場合）
- **HRV4Training（Dropbox 経由）**: RHR、HRV（rMSSD）、Motivation、Mood、Soreness、Fatigue
- **Garmin / Strava（ワークアウト）**: 活動ログ（ラン、バイクなど）

---

## 日次運用フロー

1. 朝、**HRV4Training** で測定する
2. HRV4Training で **`Export Data > Dropbox`** を実行する
3. Intervals.icu 側で Dropbox 連携により自動取り込みされる
4. Intervals.icu の Wellness 画面で、RHR / HRV / 主観指標が更新されているか確認する
5. Garmin は 24/7 装着のまま、Sleep Time / Sleep Score を自動取得する

---

## 運用上の注意点

- **Garmin と HRV4Training で同じ指標を重複取り込みしない**
  - 例: RHR / HRV は HRV4Training 側に統一する
- **HRV4Training は「Export」操作が必要**
  - Dropbox 連携の認証だけではデータは送信されない
- **CSV の異常値（例: `VO2max = 0`）が取り込みエラーの原因になることがある**
  - 必要に応じて該当項目の取り込みを OFF にする

---

## 次のステップ（任意）

- Intervals.icu の Wellness 画面を前提に、**ウルトラレース向けの最小監視項目セット**を確定する
  - 例: HRV（rMSSD）、RHR、Motivation、Mood、Soreness、Fatigue、Sleep Time、Sleep Score
- 週次サマリー（Google Apps Script / スプレッドシートなど）へ、これらをどう連携・表示するかを設計する
