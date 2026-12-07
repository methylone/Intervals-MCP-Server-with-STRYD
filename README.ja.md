[English](README.md) | 日本語

# Intervals.icu MCP Server — Stryd ランナー向け

一言でいうと、Claude のような AI アシスタントに Intervals.icu のトレーニングデータを読ませ、
分析の相棒にするためのツールです。数値の計算はすべてテスト済みのコードが行い、
AI には推測させません。

![Dual PMC チャート: 上段が RSS ベースの Fitness/Fatigue/Form、下段が Stryd LBSS ベースの負荷](docs/images/dual_pmc.jpg)

*上: パワー（RSS）ベースの PMC。下: 着地衝撃（LBSS）ベースの PMC——同じアスリートの、
性質の異なる 2 種類の負荷を並べて追跡しています。*

**Stryd ランナー**のための [Intervals.icu](https://intervals.icu) MCP（Model Context
Protocol）サーバです。RSS と LBSS を組み合わせた dual PMC をはじめとするパワーベースの
ランニング分析を、「LLM に計算させない」設計で提供します。PMC の数値、心拍デカップリング、
ramp rate といった決定的な計算はすべてサーバ側で行い、AI クライアント（Claude Desktop、
Codex など）には数値の推測ではなく**解釈だけ**を任せます。

**ローカル環境で 1 人のアスリート（あなた自身）のために動かす**ことを前提としており、
ホスティング型のマルチユーザ向けサービスではありません。

## できること

- **Stryd 拡張（このサーバが存在する理由）。** Intervals.icu 標準の RSS ベース PMC に加え、
  下肢への負荷指標 **LBSS**（Lower Body Stress Score）からサーバ側の EMA 計算で第 2 の
  Performance Management Chart を生成します。代謝負荷と筋骨格系負荷を同時に追う
  **dual PMC**、ILR（Impact Loading Rate）トレンド、そしてウルトラマラソンを想定した
  週次・フェーズ単位のサマリーが得られます。LBSS / ILR のカスタムフィールド名は環境変数で
  変更できるため（`LBSS_FIELD` / `ILR_FIELD`、既定は `StrydLBSSv2` / `StrydILR`）、
  フィールドを再較正・リネームしてもコードを書き換える必要はありません。設定方法は
  [INSTALL.ja.md](INSTALL.ja.md#stryd-カスタムフィールドの設定任意) と
  [フィールドレシピ](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/wiki/LLM-Agent-Recipes)
  をご覧ください。また、`estimate_critical_impact` は Stryd API を使わずに Intervals.icu の
  ストリームデータと Critical Power から Stryd の Critical Impact を逆算するため、
  LBSS の較正もこのサーバ内で完結します。
- **コア機能（すべての Intervals.icu ユーザ向け）。** アクティビティの一覧・詳細取得、
  ウェルネス、HRV トレンド、イベント／計画ワークアウト（取得・作成・更新・削除）、
  ギア／シューズ管理（一覧・作成・引退・アクティビティへの割り当て）、アスリートサマリー、
  ストリーム単位の分析（スプリット、心拍デカップリング、勾配補正ペース、カスタムパワー／
  心拍ゾーン）を備えています。

このサーバが提供するのは**データと計算だけ**です。どうトレーニングすべきかは**判断しません**
——その解釈は、あなた自身が書いて AI クライアントに読み込ませる「ナレッジファイル」に
委ねます。詳しくは [`training-knowledge-template/`](training-knowledge-template/README.ja.md)
をご覧ください。

## レースレポート

このツールが生まれた背景と、奈良 100km ウルトラマラソンでの実戦テストの様子を
レースレポートにまとめています:

[このツールを作ってから奈良 100km ウルトラマラソンでテストするまで](https://note.com/methylone/n/n6bc221063fe3)

## クイックスタート

どこから始めればいいか迷ったら、このリポジトリの URL を Claude（またはお好みの AI
アシスタント）に貼って「セットアップを手伝って」と頼むこともできます。2 ステップで進める手順は
[AI に任せてインストールする](INSTALL.ja.md#ai-に任せてインストールする) をご覧ください。

お使いのクライアントに合うインストール方法を選んでください。詳しい手順と前提条件は
[INSTALL.ja.md](INSTALL.ja.md) にまとめています。

### 1. MCPB バンドル — Claude Desktop（最も簡単）

[最新リリース](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/releases)
から `.mcpb` バンドルをダウンロードしてダブルクリックすると、Claude Desktop に
インストールできます。表示される 3 項目（Athlete ID、API キー、タイムゾーン）を入力すれば
完了です。API キーは平文ファイルではなく **OS キーチェーン**に保管されます。

### 2. npx — 設定一行（Claude Desktop / Codex / 任意の MCP クライアント）

リポジトリのクローンもビルドも不要です。公開 npm パッケージをクライアント設定から直接指定する
だけで使えます:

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

`CACHE_DIR` は任意ですが、npx で使う場合は指定をおすすめします。未指定だとストリームキャッシュが
npx の一時的なパッケージキャッシュ配下に置かれます。詳しくは
[INSTALL.ja.md](INSTALL.ja.md#npx-でインストール) をご覧ください。

### 3. ソースから / Docker（開発・HTTP モード）

```bash
git clone https://github.com/methylone/Intervals-MCP-Server-with-STRYD.git
cd Intervals-MCP-Server-with-STRYD
npm install
cp .env.example .env      # API キー・athlete ID・タイムゾーンを記入
npm run build
```

ビルド後、stdio 経由で `build/index.js` をクライアントに設定するか、HTTP / Docker で
起動します。詳しくは [INSTALL.ja.md](INSTALL.ja.md) をご覧ください。初めての方は、
リポジトリの URL を AI クライアントに渡して、README と INSTALL.ja.md を読みながら
手順を案内してもらうこともできます。

## まず試してみる

インストールが済めば、ナレッジファイルも Stryd のカスタムフィールドも用意せずに、すぐ質問を
始められます。たとえば次のように話しかけてみてください:

- 「今週のトレーニングをまとめて」
- 「今日の PMC は？ フォームの傾向も教えて」
- 「昨日のランのスプリットと心拍デカップリングを見せて」

やり取りの一例:

> **あなた:** 今日の PMC は？
>
> **Claude:** Fitness（CTL）は 50、Fatigue（ATL）は 40 で、Form（TSB）は +10——
> フレッシュな状態です。ここ 3 週間は Fitness が着実に伸びる一方で Fatigue は横ばいを
> 保っているため、現在の負荷の上げ方は急激なスパイクではなく持続可能なペースに見えます。

自分のトレーニング哲学を反映した、より踏み込んだコーチングが欲しくなったら →
[`training-knowledge-template/`](training-knowledge-template/README.ja.md) を使って、
好みのトレーニング方針を AI クライアントに教え込めます。

## コマンドラインでの利用

同じツール群は `intervals-mcp` CLI を使ってシェルからも直接実行できます（MCP クライアントも
LLM も不要）。自動化や `jq` へのパイプ、ちょっとしたデータ確認に便利です。返すのは生データのみで、
トレーニング方法論は**適用しません**。詳しくは [docs/CLI.ja.md](docs/CLI.ja.md) をご覧ください。

## ドキュメント

- [INSTALL.ja.md](INSTALL.ja.md) — 前提条件とクライアント設定（MCPB / npx / ソース）
- [docs/CLI.ja.md](docs/CLI.ja.md) — シェルからツールを実行する
- [ARCHITECTURE.ja.md](ARCHITECTURE.ja.md) — コード構成と拡張方法
- [SECURITY.ja.md](SECURITY.ja.md) — **セキュリティとプライバシーモデル**: 通信先、
  読み書きの範囲、API キーとキャッシュの保管場所、HTTP モード
- [ROADMAP.ja.md](ROADMAP.ja.md) — 今後の予定
- [BACKGROUND.ja.md](BACKGROUND.ja.md) — なぜ作ったか・設計思想の背景
- [`training-knowledge-template/`](training-knowledge-template/README.ja.md) — AI
  クライアント用の分析ナレッジを自分で作るためのテンプレート

## セキュリティとプライバシー

このサーバの通信先は **1 つ**（intervals.icu）だけです。アカウントへの書き込みは
**計画カレンダーイベント・ギア管理／シューズ割り当て・LBSS CI テーブルの更新**に限定されて
おり、記録済みアクティビティのストリーム・指標やウェルネスデータを改変・削除することは一切
ありません（`READ_ONLY=true` で書き込みを全面的に無効化することもできます）。また、API キーは
ログに出力せず、**テレメトリも一切送信しません**。HTTP トランスポートには**アプリケーション層の
認証がありません**——個人利用では stdio（または MCPB / npx）でローカル実行し、HTTP モードを
公開インターネットに晒さないでください。書き込みツール一覧、キャッシュの中身、キーの影響範囲、
HTTP バインド設定、ビルド検証、アンインストールなどの詳細は [SECURITY.ja.md](SECURITY.ja.md)
をご覧ください。

## コントリビューション

フォーク大歓迎です——自由に持って帰って、自分好みに育ててください。プルリクエストは積極的に
メンテナンスしていないため、タイムリーなレビューを待つよりも自由にフォークしていただくことを
おすすめします。

## ライセンス

[AGPL-3.0-or-later](LICENSE)。要約すると、商用を含め自由に使用・改変・実行できますが、
配布する場合や、改変版をネットワークサービスとして運用する場合は、同じライセンスのもとで
ソースコードを公開する必要があります。クローズドなプロプライエタリ製品にすることはできません。
