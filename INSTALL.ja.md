[English](INSTALL.md) | 日本語

# インストールとセットアップ

このガイドでは、ゼロの状態から Intervals.icu MCP サーバをセットアップし、AI
クライアントに接続するまでの手順を説明します。手順を具体的に記載しているため、この
リポジトリの URL を AI アシスタントに渡してセットアップを任せることもできます
（[AI に任せてインストールする](#ai-に任せてインストールする)を参照）。

## 前提条件

**一番簡単な方法は？** 下記の **MCPB** でインストールする場合、必要なのは
**Claude Desktop** と **Intervals.icu アカウント**だけです。Node.js もターミナルも
不要です。

- **Intervals.icu アカウントと API キー:** intervals.icu の *Settings → Developer*
  を開き、API キーをコピーします。
- **アスリート ID:** 自分のカレンダーやプロフィールを表示した際の Intervals.icu の
  URL に含まれる短い文字列（例: `i12345678`）です。`0` を指定することもでき、これは
  「この API キーの所有者」を意味します。
- **Claude Desktop:** 下記の **MCPB** インストール方法で必要です。
- **Node.js >= 20.12:** **npx** または **ソースから**インストールする場合にのみ必要
  で、MCPB では不要です（サーバは Node.js 組み込みの `--env-file` フラグを使用し、
  テストスクリプトは Node.js 20.12 で追加された `--env-file-if-exists` を使用します）。
  `node --version` でバージョンを確認してください。
- **（任意）Stryd 拡張機能:** `get_current_pmc`、`get_weekly_summary`、
  `get_phase_summary`、`estimate_critical_impact` の各ツールは Stryd の負荷指標
  （LBSS / ILR）を使用します。利用するには Stryd パワーメーター**と**いくつかの
  Intervals.icu カスタムフィールド（最低限、LBSS フィールド 1 つと `StrydILR`）が
  必要です —
  [Stryd カスタムフィールドの設定](#stryd-カスタムフィールドの設定任意)を参照してください。
  （`estimate_critical_impact` は Stryd API を使わず、アクティビティのストリームと
  Critical Power から Stryd の Critical Impact を逆算します。）
  **コアツールは Stryd なしでも動作します。** 拡張機能はパワーベースの PMC を追加する
  だけです。
- **（任意）天候メトリクス:** `search_similar_activities` が使用する
  `average_feels_like` の値は、Intervals.icu の Open-Meteo エンリッチメントに由来
  します。温度フィルタを指定すると、天候データのないアクティビティは除外されます。

## MCPB でインストール（Claude Desktop・最も簡単）

Claude Desktop なら、単一の `.mcpb` バンドルからこのサーバをインストールできます。
`git clone` も Node.js のセットアップも不要です。
[最新リリース](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/releases)
から `intervals-mcp-with-stryd.mcpb` をダウンロードしてダブルクリックすると、
Claude Desktop が次の 3 項目の入力を求めます:

- **Athlete ID** — `i…`（または API キー所有者を指す `0`）。
- **API キー** — Intervals.icu の *Settings → Developer* から取得します。機密情報
  （sensitive）として扱われ、平文ファイルではなく **OS キーチェーン**に保存されます。
- **タイムゾーン** — IANA タイムゾーン名（任意・デフォルト `UTC`）。

**Stryd** ツールでデータを取得するには、別途
[Stryd カスタムフィールドの設定](#stryd-カスタムフィールドの設定任意)が必要です。
サーバ自体のインストールにはこれ以外の作業は要りません。

## npx でインストール

コマンドで MCP サーバを起動するクライアント（Claude Desktop、Codex など）をお使いの
場合は、公開されている npm パッケージを直接実行できます（clone もビルドも不要です）:

```json
{
  "mcpServers": {
    "intervals-stryd": {
      "command": "npx",
      "args": ["-y", "intervals-mcp-with-stryd"],
      "env": {
        "INTERVALS_ATHLETE_ID": "i0000000",
        "INTERVALS_API_KEY": "your-api-key",
        "ATHLETE_TIMEZONE": "Asia/Tokyo",
        "CACHE_DIR": "/absolute/path/to/intervals-cache"
      }
    }
  }
}
```

`npx` 経由では `CACHE_DIR` の指定をおすすめします（任意）。ディスク上のストリーム
キャッシュはデフォルトでサーバのインストール先配下に保存されますが、`npx` ではそこが
**揮発的な npx パッケージキャッシュ**になるため、実行をまたいでキャッシュを残したい
場合は安定した絶対パスを `CACHE_DIR` に指定してください。（キャッシュ対象は
アクティビティの*ストリーム*のみです。PMC・ウェルネス・アクティビティ一覧は常に最新を
取得します。）npm パッケージには `intervals-mcp` CLI も含まれており、`PATH` から
利用できます — 詳細は [docs/CLI.md](docs/CLI.md) を参照してください。

Stryd 拡張機能を使う場合は、
[Stryd カスタムフィールドの設定](#stryd-カスタムフィールドの設定任意)を追加してください。

> **0.10.0 以前からのアップデート:** ツールの namespace がすべてのインストール方法で
> **`intervals-stryd`** に統一されました（以前はコマンド設定が `intervals`、MCPB
> バンドルが `Intervals MCP with STRYD` でした）。コマンド設定をお使いの方は
> `mcpServers` のキーを `intervals` から `intervals-stryd` に変更してください。MCPB
> ユーザーはアップデート後に自動で新しい namespace が適用されます。旧 namespace に
> 紐づくクライアント側メモリは引き継がれませんが、一度きりのリセットであり想定どおりの
> 動作です。

## ソースからインストール（開発 / HTTP / Docker）

```bash
# 1. リポジトリをクローン
git clone https://github.com/methylone/Intervals-MCP-Server-with-STRYD.git intervals-mcp-server
cd intervals-mcp-server

# 2. 依存パッケージをインストール
npm install

# 3. テンプレートから .env を作成し、値を記入
cp .env.example .env
#   .env を編集:
#     INTERVALS_API_KEY=...        (Settings > Developer から取得)
#     INTERVALS_ATHLETE_ID=i12345678  (または 0)
#     ATHLETE_TIMEZONE=Asia/Tokyo  (任意・デフォルト UTC)

# 4. ビルド
npm run build
```

`npm run build` を実行すると TypeScript が `build/` にコンパイルされ、サーバの
エントリポイント `build/index.js` が生成されます。

ビルドの確認には `npm test`（ユニットテスト一式を実行）が使えます。ローカルでの stdio
開発には、`tsx` でソースから直接実行できる `npm run dev` が便利です。

### 任意の設定

任意の環境変数はすべて `.env.example` に記載されています。主な設定項目は次のとおりです:

- **`ATHLETE_TIMEZONE`** — IANA タイムゾーン名（例: `Asia/Tokyo`）。デフォルトは
  `UTC` です。「今日」の判定と月〜日の週境界に影響します。
- **`CACHE_DIR`** — ディスク上のアクティビティストリームキャッシュの保存先ディレクトリ。
  **絶対パスを推奨**します。起動時のワーキングディレクトリはクライアントやホスト
  （Claude Desktop、Codex、Linux サーバ）によって異なるため、相対パスだとクライアント
  ごとに別々のキャッシュが参照されてしまうためです。未設定の場合は、起動ディレクトリでは
  なくサーバ自身の場所から解決した絶対パス `<server install>/cache/streams` が使われ
  ます。キャッシュを消去すべきタイミング（FIT の再アップロードや標高補正後など、
  `clear_cache` ツールを使用）については [ARCHITECTURE.md](ARCHITECTURE.md#caching)
  を参照してください。
- **`CACHE_ENABLED`** — `true`（デフォルト）または `false`。`false` にすると
  ストリームキャッシュを完全にバイパスし、常に最新データを取得します。チャットから
  `set_cache_enabled` ツールで実行時に切り替えることもできます（再起動するとこの設定値
  に戻ります）。
- **`READ_ONLY`** — `false`（デフォルト）または `true`。`true` にするとアカウントへの
  書き込みを行う 8 ツールすべて（計画カレンダーイベント、ギア管理・割当、
  `update_lbss_ci_table`）を登録せず、Intervals.icu アカウントへの書き込みを完全に
  防ぎます。ローカルキャッシュ操作ツールは引き続き利用できます。ただしこれはローカル側
  の緩和策であり、API キー自体は全アクセス権を持ちます。詳細は
  [SECURITY.ja.md](SECURITY.ja.md) を参照してください。（MCPB 利用時は拡張機能設定の
  「Read-only mode」トグルを使用します。）
- **`LBSS_FIELD`** / **`ILR_FIELD`** — Stryd 集計ツールが読み取る Intervals.icu の
  カスタムフィールドコード（CamelCase、アンダースコア不可）。デフォルトは
  `StrydLBSSv2` / `StrydILR` です。再キャリブレーションや名称変更があってもコード変更
  なしで対応できます。LBSS 系ツールは呼び出しごとの `lbss_field` 上書きにも対応して
  おり、別フィールドとのアドホックな比較にも使えます。
  **v0.6.0 で LBSS のデフォルトが `StrydLBSSmod` から `StrydLBSSv2` に変更されました。**
  アカウントにコミュニティ版の `StrydLBSSmod` しかない場合は、
  [フィールド設定ガイド](<https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup-(日本語)>)
  に沿って `StrydLBSSv2` を作成するか、`LBSS_FIELD=StrydLBSSmod` を設定して以前の動作
  に戻してください。

### Stryd カスタムフィールドの設定（任意）

> **最短で動かすには:** 下記手順 1 の **FIELD** 検索からコミュニティ共有の
> `StrydILR` と `StrydLBSSmod` を追加し、`LBSS_FIELD=StrydLBSSmod` を設定すれば
> スクリプトの作成なしで使い始められます。より Stryd に忠実な較正が必要になったら、
> [フィールド設定ガイド](<https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup-(日本語)>)
> を参考に `StrydLBSSv2` を作成してください。

Stryd 拡張機能は Intervals.icu の**カスタムアクティビティフィールド**を読み取ります。
これらは組み込みではなく、コミュニティ共有または自作のフィールドを自分のアカウントへ
追加して使います。最低限 **`StrydILR`** と **LBSS フィールド 1 つ**が必要で、残りは
任意です。

追加手順は次のとおりです:

1. Intervals.icu で **Settings → Sport Settings → RUN → CUSTOM FIELDS**（ボタン）を
   開くと、**Activity Fields** ダイアログが表示されます。ここで **ADD FIELD** から新規
   作成するか、虫眼鏡アイコンの **FIELD** 検索からコミュニティ共有フィールドを追加でき
   ます。（フィールドの作成・編集は **TYPE / DESCRIPTION / SCRIPT** の各タブで行い
   ます。小数桁は「Decimals」ではなく **Format**（例: `.1f`）で指定します。）

2. 以下のフィールドを追加します。**`StrydILR` と LBSS フィールド 1 つが必須**、残りは
   任意です:

   | フィールドコード（本サーバが読み取る） | 必須? | 内容 / 入手方法 |
   |---|---|---|
   | `StrydLBSSv2` *または* `StrydLBSSmod` | **必須**（LBSS フィールド 1 つ） | Lower Body Stress Score — LBSS ベースの PMC に必要です。`StrydLBSSv2` は Stryd に忠実な再キャリブレーション版で**コミュニティ検索には表示されません**。[フィールド設定ガイド](<https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup-(日本語)>)から作成してください。コミュニティ共有の `StrydLBSSmod`（*miguell* 共有）は検索可能で、`LBSS_FIELD=StrydLBSSmod` を設定すれば利用できます。 |
   | `StrydILR` | **必須** | Impact Loading Rate（衝撃負荷率）。コミュニティ共有（*Knuefi*）— **FIELD** 検索から追加します。 |
   | `StrydILRTreshold` | 任意 | 閾値における ILR。コミュニティ共有（*miguell*）。**本サーバでは使用しません**（Intervals.icu アプリ内の ILR 表示に使われます）。コードは **`Treshold` の綴りを含めて**正確に一致させる必要があり、"ILR@CP Calculator" カスタムフィールドに依存します（詳細は Intervals.icu 上のフィールド説明を参照）。 |
   | `EccLBSS` | 任意 | Eccentric（下り）LBSS。`get_weekly_summary`、`get_phase_summary`、`search_similar_activities` に `include_ecc=true` を渡した際に読み取られます（`ECC_FIELD` で変更可能）。作成方法は[フィールド設定ガイド](<https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/Stryd-LBSS-v2-Field-Setup-(日本語)>)を参照してください。 |

3. 追加が完了すると、**新しい Run アクティビティ**にこれらの値が記録されるようになり、
   `get_current_pmc`、`get_weekly_summary`、`get_phase_summary`、および
   `get_activity_detail` / `search_similar_activities` の ILR フィールドでデータが
   利用できるようになります。

**過去のアクティビティについて:** 新しいアクティビティには自動でこれらのフィールドが
付与されます。Stryd の LBSS / ILR データは概ね **2025 年 11 月**以降でのみ利用可能な
ため、それより前のアクティビティにはいずれにせよ値は入りません。それ以降の過去の
アクティビティについては、Intervals.icu 上で再処理（Reprocess）することで値を
バックフィルできます。

## クライアントの接続

クライアント設定では必ず絶対パスを使用してください。
`/absolute/path/to/intervals-mcp-server` は実際のチェックアウト先パスに、認証情報は
ご自身の値に置き換えてください。

### Claude Desktop — stdio（推奨）

`claude_desktop_config.json` を編集します
（macOS の場合は `~/Library/Application Support/Claude/claude_desktop_config.json`）:

```json
{
  "mcpServers": {
    "intervals-stryd": {
      "command": "node",
      "args": ["/absolute/path/to/intervals-mcp-server/build/index.js"],
      "env": {
        "INTERVALS_API_KEY": "your_api_key_here",
        "INTERVALS_ATHLETE_ID": "i12345678",
        "ATHLETE_TIMEZONE": "Asia/Tokyo"
      }
    }
  }
}
```

Claude Desktop を再起動すると、`intervals-stryd` のツールが表示されるようになります。

### Codex CLI — stdio

Codex は設定ファイル（例: `~/.codex/config.toml`）から MCP サーバを読み込みます。
stdio のエントリ例は次のとおりです:

```toml
[mcp_servers.intervals-stryd]
command = "node"
args = ["/absolute/path/to/intervals-mcp-server/build/index.js"]
env = { INTERVALS_API_KEY = "your_api_key_here", INTERVALS_ATHLETE_ID = "i12345678", ATHLETE_TIMEZONE = "Asia/Tokyo" }
```

（正確なスキーマはお使いのクライアントの最新 MCP ドキュメントを参照してください。上記
は stdio MCP サーバ設定の代表例です。）

> **Codex の STDIO 設定に関する注意:** Codex と Claude Desktop では、stdio MCP サーバ
> の設定 UI が異なります。Codex ではコマンド引数を**個別のエントリ**（引数 1 つにつき
> 1 項目、上記の `args = [ ... ]` 配列と同様）として入力する必要があります。引数リスト
> 全体を 1 つのフィールドにまとめて貼り付けると、1 つの引数としてそのまま渡されてしまい
> 起動に失敗します。`args` に複数要素を指定する場合（例:
> `["--env-file", ".env", "build/index.js"]`）は特に注意してください。

### HTTP モード（上級者向け — 先に SECURITY を読むこと）

> ⚠️ Streamable HTTP モードには**アプリケーション層の認証がありません**。ホスト上で
> 直接起動した場合、`MCP_HOST` のデフォルトは `127.0.0.1`（ループバックのみ）です。
> 信頼できる LAN や VPN（例: Tailscale）上の別端末から接続する場合は、明示的に
> `MCP_HOST=0.0.0.0`（または Tailscale IP などの特定インターフェース IP）を指定して
> ください。必ず信頼できるネットワーク / VPN 内でのみ運用し、**公開インターネットには
> 絶対に露出させないでください**。詳細は [SECURITY.ja.md](SECURITY.ja.md) を参照して
> ください。

HTTP モードでサーバを起動します:

```bash
MCP_TRANSPORT=http node --env-file .env build/index.js                          # ループバックのみ (127.0.0.1:8080)
MCP_TRANSPORT=http MCP_HOST=0.0.0.0 MCP_PORT=3000 node --env-file .env build/index.js
```

Claude Desktop は HTTP MCP サーバへ直接接続できないため、`mcp-remote` でブリッジ
します。エンドポイントが HTTPS ではないため `--allow-http` が必要です:

```json
{
  "mcpServers": {
    "intervals-stryd": {
      "command": "npx",
      "args": ["mcp-remote", "http://<server-host-on-your-vpn>:8080/mcp", "--allow-http"]
    }
  }
}
```

サーバ上で 24 時間常時稼働させるには、`systemd` などのプロセスマネージャで管理します
（`Environment=MCP_TRANSPORT=http`、VPN / LAN 経由で使う場合は
`Environment=MCP_HOST=0.0.0.0`、および `.env` を指す `EnvironmentFile` を設定した
`simple` サービスとして `node build/index.js` を起動）。または下記の Docker を利用して
ください。

### Docker で実行（HTTP モード）

`Dockerfile` と `docker-compose.yml` を同梱しています。コンテナは HTTP モードで動作
するため、同じセキュリティ上の注意が当てはまります。信頼できるネットワーク内のみで
運用し、公開インターネットには絶対に露出させないでください。

```bash
cp .env.example .env        # API キー・アスリート ID・タイムゾーンを記入
docker compose up -d --build
curl http://127.0.0.1:8080/health   # -> {"status":"ok",...}
```

イメージはマルチステージの Node 22 Alpine ビルドで、非 root ユーザーで動作し、
`/health` の HEALTHCHECK を備え、本番依存パッケージとコンパイル済み `build/` のみを
含みます。認証情報は compose の `env_file` 経由で `.env` から読み込まれ、ストリーム
キャッシュは名前付きボリューム `intervals-cache` に保存されます。compose の
`environment:` で `MCP_HOST=0.0.0.0`（ホストやネットワークから公開ポートへ到達できる
よう、ローカルの `127.0.0.1` デフォルトを上書き）と `CACHE_DIR=/data/cache/streams`
（`.env` にホスト向けの `CACHE_DIR` が書かれていてもコンテナ内で安全に上書き）を強制
指定しています。

compose を使わずに実行する場合:

```bash
docker build -t intervals-mcp .
docker run -d --name intervals-mcp -p 8080:8080 \
  --env-file .env -e MCP_TRANSPORT=http -e MCP_HOST=0.0.0.0 \
  -e CACHE_DIR=/data/cache/streams \
  -v intervals-cache:/data/cache/streams intervals-mcp
```

クライアントとの接続（`mcp-remote` の設定など）は、上記の HTTP モードと同じ手順です。

## AI に任せてインストールする

このリポジトリはセットアップに必要な情報をすべて含んでいるため、AI アシスタントに
作業を任せることもできます:

1. AI アシスタント（Claude / Codex）にこのリポジトリの URL を渡し、`README.md`、この
   `INSTALL.ja.md`（または `INSTALL.md`）、`ARCHITECTURE.md` を読むよう依頼します。
2. リポジトリのクローン、`npm install`、`.env.example` からの `.env` 作成、
   `npm run build` を依頼します。API キーとアスリート ID は求められたタイミングで
   入力してください（自分が管理していない、共有・ログ記録されるチャットに機密情報を
   貼り付けないでください）。
3. お使いのクライアント（Claude Desktop / Codex）向けに、絶対パスを埋めた設定
   ブロックを生成するよう依頼します。
