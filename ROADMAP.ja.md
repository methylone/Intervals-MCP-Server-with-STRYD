[English](ROADMAP.md) | 日本語

# ロードマップ

本リポジトリは現状のまま公開している個人プロジェクトです。固定のスケジュールはなく、
方向性も今後の必要に応じて変わる可能性があります。

## 実装済み（Shipped）

以前「Planned next」として挙げていた項目はすべてコードベースに取り込まれました。

- **CLI フロントエンド** — MCP 経由だけでなく、`intervals-mcp` バイナリを使ってシェルから
  直接ツールを実行できるようになりました（`intervals-mcp list`、
  `intervals-mcp schema <tool>`、`intervals-mcp instructions`、
  `intervals-mcp <tool> '<json>'`）。詳細は [docs/CLI.ja.md](docs/CLI.ja.md) を参照してください。
- **トランスポート非依存の分離** — ツール定義がトランスポートから切り離されました
  （`ToolDef`: ハンドラは素のデータを返し、サーフェスごとの薄いアダプタが MCP 向け・
  CLI 向けに整形します）。MCP コンテンツエンベロープから独立した単一ソース（Single Source of
  Truth）になっています。詳細は [ARCHITECTURE.ja.md](ARCHITECTURE.ja.md) を参照してください。
- **インターバル構造に基づくブロック分割（`split_method: "intervals"`）** —
  `get_activity_streams_summary` が Intervals.icu の検出済みワークアウトブロック
  （`GET /activity/{id}?intervals=true` の `icu_intervals` による `WORK` / `RECOVERY` 境界）
  に沿って直接分割できるようになりました。ウォームアップや短いリカバリーを距離スプリットに
  吸収させず保持し、ブロックごとの `interval_type`、`group_id`、`elapsed_sec`、および
  ブロック内デカップリングを返します。
- **サーバ instructions への分析メソドロジー追記** — `src/instructions.ts` に、デバイス / Stryd の
  `average_temp` が体温・足部熱のバイアスを含む点（外気温には `average_weather_temp` /
  `average_feels_like` を使い、センサ温度は相対比較のみに使う）と、前半・後半比較による
  心拍デカップリングは定常的な連続走向けであり構造化インターバルには適用できない点を明記しました。

配布形態も整備済みです: npm パッケージ（`intervals-mcp-with-stryd`、`npx` での 1 行セットアップ）
および、API キーを OS キーチェーンに安全に保管できる Claude Desktop 向けワンクリック
インストール用の MCPB バンドルを提供しています。

## 今後の予定（Planned next）

当初計画していたマイルストーンはすべて実装済みです。今後の機能追加（複数アクティビティの
並列ストリーム比較や、追加のランニングダイナミクス拡張など）は、日々のトレーニング分析の
ニーズに応じて進めていきます。

公開時期の確約はありません。フォークして独自に発展させていくことも歓迎します。
