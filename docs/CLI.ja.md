[English](CLI.md) | 日本語

# Intervals MCP Server — CLI ガイド

MCP サーバが公開しているすべてのツールは、MCP プロトコルを介さずにシェルから直接実行
することもできます。CLI は**ツールを 1 回だけ実行**し、結果の JSON を stdout に出力して
終了します——デーモンも、セッションも、LLM も不要です。

## 呼び出し方

npm パッケージをインストールしている場合、`intervals-mcp` バイナリが `PATH` に通っています。

```bash
intervals-mcp list                      # 登録済みツールの一覧を表示
intervals-mcp schema <tool>             # 指定ツールの JSON Schema とメタデータを確認
intervals-mcp instructions              # サーバの分析メソドロジー instructions を JSON 出力
intervals-mcp <tool> '<json-args>'      # ツールを 1 回実行（args は JSON オブジェクト文字列、既定は {}）
intervals-mcp <tool> '<json>' --raw     # コンパクト JSON で出力（既定は整形出力）
intervals-mcp --help
```

ソースのチェックアウトから実行する場合は `node build/cli.js …`（または `npm run cli -- …`）を使います。

```bash
node build/cli.js list
node build/cli.js schema get_activity_streams_summary
node build/cli.js instructions | jq -r .instructions
node build/cli.js get_current_pmc
node build/cli.js get_weekly_summary '{"week_start":"2026-06-01"}'
```

- stdout には**純粋な JSON のみ**を出力し、診断メッセージ・ログ・エラーは **stderr** へ
  出力します。そのため `| jq` でそのままパイプ処理できます（`list`、`schema`、
  `instructions` もすべて `--raw` に対応しています）。
- `list`、`schema <tool>`、`instructions`、`--help` は **API 資格情報なし**で動作します
  （`INTERVALS_API_KEY` / `INTERVALS_ATHLETE_ID` の設定は不要）。`list` と `schema` は
  MCP サーバと同様に `READ_ONLY=true` を反映し、`instructions` は `ATHLETE_TIMEZONE`
  （既定 `"UTC"`）、`LBSS_FIELD`（既定 `"StrydLBSSv2"`）、`READ_ONLY` を反映します。
- ツール実行時の認証情報は `.env`（`INTERVALS_API_KEY` / `INTERVALS_ATHLETE_ID`）から
  読み込み、CLI フラグでは受け取りません（`ps` 等から資格情報が漏れるのを防ぐため）。
  npm / npx 経由で実行する場合は、環境変数として export するか `.env` のあるディレクトリ
  から実行してください。
- 終了コード: `0` 成功 / `1` ツール実行エラー / `2` 引数エラー。
- `npm run cli -- <tool> '<json>'` でも実行できますが、パイプでつなぐ場合は npm のバナーが
  stdout に混入する恐れがない `intervals-mcp` または `node build/cli.js` の直接実行を推奨します。

## CLI と Claude（MCP）の使い分け — 重要なポイント

両者は「簡易版と本格版」ではなく、**役割が異なります**。

- **CLI** → **データや数値が欲しいとき**。決定的でスクリプトに組み込みやすく、トークン消費も
  ゼロ。ただし**解釈は一切行いません**。
- **Claude（MCP 経由）** → **解釈や分析が欲しいとき**。トレーニング負荷の評価、計画と実績の
  乖離分析、次の一手の提案など。

「MCP の設定が面倒だから CLI にしよう」というのは半分だけ正解です。より正確には、欲しいのが
解釈ではなく数値だけなら対話プロトコルは過剰装備ですが、解釈が目的なら CLI は MCP の代替には
なりません——CLI が返すのは生の JSON だけです。

## 向いている用途

- **無人自動化**（cron / systemd timer / CI）— たとえば毎朝 `get_current_pmc` を取得して
  時系列 DB に保存したり、ホームダッシュボードや Home Assistant のセンサに流したりする用途。
  コストや非決定性の面から、無人バッチ処理に LLM は向きません。
- **パイプライン連携**（`jq` / SQLite / 簡易グラフ描画）:
  `node build/cli.js get_activities '{…}' | jq …`
- **ターミナルでのスポット確認** — SSH 接続中に「今日の PMC だけ見たい」といった低遅延・
  決定的な照会。
- **サーバ自身の動作確認・デバッグ** — Claude Desktop や MCP ブリッジ一式を立ち上げずに
  ツール単体を叩けるため、開発ループを速く回せます。
- **ヘッドレス / SSH 環境での再現可能なスクリプト出力**。

## できないこと・制約（必読）

CLI は**生データを返すだけで、解釈は一切行いません**。なかでも次の構造的な違いが重要です。

> **サーバの分析メソドロジー（`buildServerInstructions()`）は、ツールの出力には自動添付されません。**
> MCP 経由では接続の初期化時に LLM クライアントのコンテキストへ自動注入されますが、
> `intervals-mcp <tool>` だけを実行するスクリプトやエージェントは、`intervals-mcp instructions`
> も併せて読まない限り**メソドロジー抜きの生データ**を受け取ることになります。

これは机上の話ではなく、実運用で実際に問題が起きています。コンテキストを持たないエージェントに
生データだけを渡すと、**一見もっともらしいが誤った、汎用フィットネスアプリ的な誤読**が生まれます。
実例（匿名化済み）を挙げます。

- ある分析エージェントは「安静時心拍 ↑、推定 VO2max ↓、eFTP ↓、HRV ↓ ＝ 機能的オーバーリーチング /
  慢性疲労」と結論づけました。表面的には妥当に見えます。
- しかし実際にはウルトラ志向の選手（イージーペース中心＋大きな獲得標高）でした。**VO2max と
  eFTP はモデルによる推定値**であり、このトレーニング特性では異常がなくても低下します。
  Garmin の VO2max はペース対心拍の回帰モデル（そのため遅いペースや登りで下がる）であり、
  eFTP も高強度データがないと下がります。HRV も実際には初期に一段下がった後は概ね横ばいでした。
  「低下」と読まれた大半は、**テーパー期特有の見た目を疲労と取り違えたもの**でした。
- ウルトラマラソンのような専門的な文脈では一般的な解釈だけでは不十分であり、**メソドロジー
  （LBSS、dual PMC、rMSSD / CV、モデル推定指標の扱い方）**こそが結論の正誤を分けます。

その他の制約:

- **ツールや引数の自動選択はしません。** ツール一覧と入力 JSON Schema の確認には
  `intervals-mcp list` および `intervals-mcp schema <tool>` を使ってください。CLI 自体に
  自然言語ルータはありません。
- 認証情報は `.env` または環境変数のみから読み込み、CLI フラグでは渡せません。
- 「軽量インストール版」ではありません——CLI が動かしているのはサーバ本体と同じコードです。
  軽量なのは**ランタイムとプロトコル面**（デーモンなし・LLM なし）です。

## コーディングエージェント（Claude Code 等）と併用する場合

CLI でデータを取得し、**さらに**エージェントに解釈させたい場合は、生の JSON だけを渡さないで
ください。次のいずれかの方法をとってください。

1. **解釈は MCP / メソドロジー層に通す** — 取得は CLI で行い、判断は `instructions` が
   自動注入される MCP 経由の Claude に任せる。
2. **CLI のイントロスペクション用サブコマンドでメソドロジーとスキーマを読み込ませる** —
   コーディングエージェントにツール実行や数値解釈をさせる前に、サーバの分析メソドロジー
   （加えて選手固有の `training-knowledge` — アスリート設定、メソドロジールール、計画）を
   読み込ませ、引数スキーマも直接参照させます。

   ```bash
   intervals-mcp instructions | jq -r .instructions   # サーバのメソドロジーとフィールド定義
   intervals-mcp list                                 # 有効なツール一覧
   intervals-mcp schema get_activity_streams_summary  # 1 ツールの JSON Schema とメタデータ
   ```

> 要点: **CLI はデータの蛇口であり、アナリストではありません。** アナリストはメソドロジーを備えた
> AI クライアント（Claude など）である必要があります。種目が専門的になるほど（ウルトラマラソンなど）、
> そのメソドロジーの有無が結論の正しさを左右します。
