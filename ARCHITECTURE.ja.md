[English](ARCHITECTURE.md) | 日本語

# アーキテクチャ

このサーバは [Intervals.icu](https://intervals.icu) の REST API を
[Model Context Protocol](https://modelcontextprotocol.io)（MCP）サーバとして公開し、
AI クライアント（Claude Desktop、Codex など）が型付けされたツールを通じて単一アスリートの
トレーニングデータを読み取り・分析できるようにします。

## ディレクトリ構成

```
src/
├── index.ts                 # MCP 構成ルート: registerToolDef で TOOLS を登録し、トランスポート（stdio / HTTP）を接続
├── cli.ts                   # CLI 構成ルート: runToolDef で TOOLS を実行（index.ts から独立）
├── tool-registry.ts         # ToolDef 型と TOOLS 配列 — トランスポート非依存の単一ソース（Single Source of Truth）
├── config.ts                # 環境変数のバリデーション（Zod）。config_ をエクスポート
├── instructions.ts          # buildServerInstructions(timeZone, lbssField, readOnly) — AI クライアント向けガイダンス
├── adapters/                # サーフェスごとの薄いアダプタ（トランスポート非依存; express / index.ts への依存なし）
│   ├── mcp.ts               # registerToolDef(server, tool) — Zod パース＋MCP コンテンツエンベロープ整形
│   └── cli.ts               # runToolDef(tool, args, {raw}) — Zod パース＋stdout 用 JSON 文字列化
├── core/                    # 汎用 Intervals.icu アクセス（Stryd 固有ロジックを含まない）
│   ├── intervals-client.ts  # REST クライアント — 単一の request() ヘルパ＋エンドポイントごとの薄いメソッド
│   ├── cache.ts             # ディスク上のストリームキャッシュ（不変なストリーム応答向け）
│   ├── types.ts             # API レスポンス / 入力の型定義
│   └── tools/               # 1 ツール 1 ファイル: xxxTool: ToolDef をエクスポート
├── extensions/              # core/ と utils/ に依存する任意・自己完結型の拡張モジュール
│   └── stryd/               # Stryd パワーメータ向け: LBSS ベース PMC、週次・フェーズサマリー
│       ├── lbss-calculator.ts
│       ├── types.ts
│       └── tools/           # xxxTool: ToolDef をエクスポート
└── utils/                   # 純粋で決定的なヘルパ関数（I/O なし）
    ├── date.ts              # 暦日演算＋タイムゾーン対応の today() / formatDate()
    ├── ema.ts               # 指数移動平均（EMA）
    ├── stream-processing.ts # ストリーム分割 / 心拍デカップリング / EF
    └── hrv-trends.ts        # ローリング HRV 統計
```

## 設計原則

1. **コアと拡張の分離。** `core/` は Intervals.icu API に対する薄く汎用的なラッパーです。
   特定の指標エコシステムに固有の処理（Stryd の LBSS / ILR など）はすべて `extensions/`
   配下に配置し、独立して追加・削除できるようにしています。

2. **一方向の依存関係。** `core/` と `utils/` は **`extensions/` を決してインポートしません**。
   拡張モジュールが `core/` と `utils/` を*下向きに*インポートします。両レイヤが交わるのは
   全ツールを `TOOLS` 配列（単一ソース）に集約する `tool-registry.ts` のみです。2 つの構成ルート
   である `index.ts`（MCP）と `cli.ts`（CLI）はそれぞれ独立して `TOOLS` を消費し、互いに
   インポートしません（この不変条件は `grep -rn "extensions/" src/core src/utils` が空を返す
   ことでいつでも検証できます）。

3. **サーバ側での決定的な計算。** EMA、PMC、心拍デカップリングなどの計算は `utils/`
   （および `extensions/`）の純粋関数として実装し、ユニットテストで検証します。LLM には
   計算済みの数値を渡し、モデルには再計算ではなく**解釈**に専念させます。

4. **ツールの粒度。** コアツールは生に近いデータを返します（柔軟だがトークン消費が大きい）。
   拡張ツールは事前集計済みのサマリーを返します（トークン効率が高く、レビュー向き）。
   クライアントは `instructions.ts` のガイダンスに沿ってタスクに適したツールを選択します。

## 主要パターン

### ツール定義 — `export const xxxTool: ToolDef`

各ツールは 1 ファイル 1 ツールで定義し、トランスポート非依存の `ToolDef`
（`{ name, title, description, schema, handler }`）をエクスポートします。ハンドラは
**生データ**を返すだけで、エンベロープ化やフォーマット整形はアダプタの責務です。

```ts
import type { ToolDef } from "../../tool-registry.js";

export const getActivitiesTool: ToolDef = {
  name: "get_activities",
  title: "Get Activities",
  description: "...",
  schema: { /* Zod の入力スキーマ（デフォルト値はアダプタの parseAsync が適用） */ },
  handler: async (args) => {
    // ... intervalsClient を呼び出し、結果を整形 ...
    return result; // 生データを返す; 回復不能なエラーは throw
  },
};
```

`tool-registry.ts` がすべての `xxxTool` を `TOOLS` に集約します。MCP ルート（`index.ts`）は
`registerToolDef`（`adapters/mcp.ts`、結果を MCP コンテンツエンベロープで包む）経由で登録し、
CLI ルート（`cli.ts`）は `runToolDef`（`adapters/cli.ts`、stdout 向け JSON 文字列に整形）
経由で実行します。新しいツールを追加するには、ファイルを作成して `yourTool: ToolDef` を
エクスポートし、`tool-registry.ts` の `TOOLS` に追加するだけです——`index.ts` や `cli.ts`
を変更する必要はありません。

### API クライアント — 単一の `request()` ヘルパ

`core/intervals-client.ts` は、認証（API キーによる HTTP Basic 認証）、URL・クエリ構築、
エラー処理、空ボディ（`204`）処理を単一の private ヘルパ `request<T>()` に集約しています。
各 public メソッド（`getActivities`、`createEvent` など）はそれを呼び出す薄いラッパーです。
ストリーム応答は不変であるため、`getActivityStreams()` は API を呼ぶ前に `core/cache.ts`
（ディスクキャッシュ）を参照します。

## キャッシュ

ディスクにキャッシュされるのはアクティビティの**ストリームデータ**（`getActivityStreams`
経路）のみです。PMC、アクティビティ一覧、ウェルネス、イベント、その他すべてのエンドポイントは
毎回ライブ取得され、キャッシュされません。

- **安全な理由。** アクティビティごとのストリームは一度記録されると不変であるため、
  **TTL も自動エビクションもありません**——キャッシュヒットは記録済みデータに対して常に有効です。
- **保存場所。** `CACHE_DIR` で指定します。未設定時は、クライアントによって異なる起動時の
  カレントディレクトリではなく、サーバ自身のモジュール位置から解決した絶対パス
  `<package root>/cache/streams` を使用します。1 アクティビティにつき 1 ファイル
  （`{activityId}.json`）で保存されます。
- **唯一の注意点 — 上流での変更は自動検知されません。** Intervals.icu 側でストリームデータが
  書き換わってもサーバには通知されません。**FIT ファイルの再アップロード**、
  **標高補正の再実行**、**アクティビティのトリミング**を行った場合、キャッシュ済みストリームは
  古くなるため、`clear_cache` ツール（全アクティビティ、または単一の `activity_id` 指定）や
  `rm -rf <CACHE_DIR>` で手動クリアしてください。FTP / CP の再計算はストリームを変更しないため
  クリア不要です。自動的な鮮度判定をあえて持たせていないのは、`Activity` オブジェクトに信頼できる
  ストリーム更新時刻がなく、推測ベースの無効化では FTP / CP 再計算時に誤作動するためです。
  代わりに、ユーザが上流での編集に言及した際にキャッシュをクリアするよう、サーバの instructions
  でクライアントに指示しています。
- **有効 / 無効の切り替え。** 永続的な既定値は `CACHE_ENABLED`（既定で有効）で決まります。
  `set_cache_enabled` ツールで実行時に切り替えられますが、この実行時フラグはプロセス全体で共有され
  （HTTP セッション間で共通）、**非永続**のため再起動すると `CACHE_ENABLED` の既定値に戻ります。
  無効化中は `cacheGet` / `cacheSet` が短絡されるため、ストリーム系ツールは常に最新を取得し
  ディスクへの書き込みも行いません。なお、**無効化はキャッシュを*参照しない*だけで削除はしません**
  ——既存ファイルは `clear_cache` でクリアするまでディスクに残ります。

## 新しい拡張の追加方法

1. `src/extensions/<name>/` を作成し、独自の `types.ts`、純粋な計算モジュール、および各ファイルが
   `xxxTool: ToolDef` をエクスポートする `tools/` ディレクトリを配置します。
2. インポートは `core/` と `utils/` からのみに限定します（逆方向の依存は禁止）。
3. ツールを `tool-registry.ts` の `TOOLS` に登録します（MCP・CLI の両サーフェスに自動で反映されます）。

## サーフェスとトランスポート

ツール定義はトランスポート非依存であり、各サーフェスは共有の `TOOLS` レジストリに対する薄い
アダプタとして機能します。構成ルートは 2 つあります。

- **MCP サーバ**（`index.ts` + `adapters/mcp.ts`）— AI クライアント向けサーフェス。
  `MCP_TRANSPORT` に応じてトランスポートを選択します。

  | モード | 値 | 用途 |
  |---|---|---|
  | **stdio**（既定） | `stdio` | ローカルクライアント（Claude Desktop / Codex）がプロセスを直接起動。個人利用に推奨。 |
  | **Streamable HTTP** | `http` | `<MCP_HOST>:<MCP_PORT>`（既定 `127.0.0.1:8080`、Docker 環境や明示指定時は `0.0.0.0`）で待ち受ける Express サーバ。`POST/GET/DELETE /mcp` と `GET /health` を提供。複数クライアント対応で、ループバック以外にバインドすればネットワーク経由でもアクセス可能。 |

- **CLI**（`cli.ts` + `adapters/cli.ts`）— 同じツールをターミナルから実行するサーフェス。
  `cli list`、`cli schema <tool>`、`cli instructions` は資格情報なしでサーバ情報を参照でき、
  `cli <tool> '<json-args>' [--raw]` はツールを 1 回実行して JSON を出力します（既定で整形出力、
  `--raw` でコンパクト出力）。stdout には純粋な JSON のみ、stderr には診断メッセージを出力し、
  終了コードは `0` / `1` / `2` です。`cli.ts` は `index.ts` をインポートしないため、CLI が
  Express や MCP ランタイムを読み込むことはありません。詳細は [docs/CLI.ja.md](docs/CLI.ja.md)
  を参照してください。

HTTP モードには**アプリケーション層の認証がありません**（既定では `127.0.0.1` にバインドされ、
Docker 内または `MCP_HOST=0.0.0.0` の明示指定時のみ `0.0.0.0` にバインドされます）。
パブリックインターネットには**公開しないでください**——詳細は [SECURITY.ja.md](SECURITY.ja.md)
を参照してください。1 台のマシンで単独利用する場合は、よりシンプルで安全な stdio モードを推奨します。
