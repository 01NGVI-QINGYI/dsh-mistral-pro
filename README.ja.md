# dsh-mistral-pro

DeepSeek Harness で Mistral のサブスクリプション（Vibe Pro / Team）を利用するためのプラグインです。`mistral-pro` モデルルートの追加、複数アカウントのフェイルオーバー、入力欄ツールバーからの使用量確認に対応しています。

![version](https://img.shields.io/badge/version-0.1.14-555?style=flat-square) ![DSH](https://img.shields.io/badge/DSH-%3E%3D0.2.1--rc.5%20%C2%B7%200.3.x-4c84f4?style=flat-square) ![license](https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square) ![EN · 中 · 日](https://img.shields.io/badge/EN%20%C2%B7%20%E4%B8%AD%20%C2%B7%20%E6%97%A5-555?style=flat-square)

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

---

![Mistral Pro 使用量パネル](docs/images/usage-ja.png)

> **30 秒でわかる特徴**
> - **プランの月次枠をそのまま利用**：API キーを 1 つ登録するだけで使え、まずプラン内の月次枠から消費されます。
> - **複数アカウントを自動切り替え**：上限到達やレート制限時（出力開始前）に、自動で次のアカウントへ切り替わります。
> - **残量をその場で確認**：入力欄横の `● Mistral` ボタンから、消化率とリセット時刻をすぐ確認できます。

## インストール

動作環境: DSH `>= 0.2.1-rc.5`、Node `^22.19.0 || >=24.0.0`

> **DSH 0.3.x 対応**: `@deepseek-ai/dsh-llm` は 0.3.0 で `assertUsableApiKey` エクスポートを削除しました。本バージョンは同等の実装を同梱するため（`lib/api-key.js`）、同じビルドが 0.2.x と 0.3.x の両方で動作します。


パッケージ化した tarball からのインストールを推奨します。

```sh
npm pack
dsh plugin --profile desktop add /absolute/path/to/dsh-mistral-pro-0.1.10.tgz
```

開発時はディレクトリを直接指定してリンクすることも可能です。

```sh
dsh plugin --profile desktop add /absolute/path/to/dsh-mistral-pro
```

ディレクトリ指定ではシンボリックリンクが作成されます。pnpm はリンク先の `peerDependencies` を解決しないため、リポジトリ内には現在の profile の共有依存を参照する `node_modules/@deepseek-ai/*` のリンクを同梱しています（tarball には含まれません）。

追加後、**Plugins** ページで `dsh-mistral-pro` を有効化し、ページを再読み込みしてください。

## アカウントの登録

**Settings → Mistral Pro → Accounts** を開きます。

1. **Add account** をクリックし、表示用のアカウント名を入力します（表示と並び順のみに使用されます）。
2. **Credential reference** に `MISTRAL_API_KEY` などの環境変数名を指定します。
3. パスワード欄に API キーを貼り付けて **Set key** を押します。キーは DSH のクレデンシャルストアに保存され、ブラウザ側には再表示されません。
4. **Test** を押すと `/v1/models` にリクエストを送り、疎通を確認します。

API キーは [Code › Vibe CLI](https://chat.mistral.ai/code/extensions) から発行できます。同じキーで無料枠・有料プラン・従量課金のすべてに対応しており、リクエスト時はプランの月次枠から優先的に消費され、超過分が従量課金になります。

複数アカウントを登録した場合はリストの上から順に使用されます（↑ / ↓ で並び替え可能）。最上位の有効なアカウントがメインとなり、エラーで別アカウントへ切り替わった場合はプロセス終了までメモリ上で優先順位が入れ替わります（設定ファイル自体は書き換わりません）。

## モデル管理

**Settings → Mistral Pro → Models** には、内蔵カタログと `/v1/models` から取得したモデルが一覧表示されます。**Visible** のチェックを外すとモデル選択リストから非表示になります。コンテキスト長・最大出力トークン数・**Default effort**（リクエスト時の `reasoning_effort`）はモデル単位で変更できます。

内蔵カタログ（2026-11 時点、全 19 件・既定で 11 件表示）。キーがある場合は `/v1/models` を優先し、同じモデルの別名は 1 件にまとめます:

| モデル | コンテキスト | 推論強度 |
| --- | --- | --- |
| `mistral-large-4` | 1M | low / medium / high |
| `mistral-small-2603` | 256K | none / low / medium / high |
| `mistral-medium-3-5` | 128K | none / low / medium / high |
| `zai-glm-5-3` | 1M | low / high / max |
| `zai-glm-5-3-flash` | 1M | low / high / max |
| `deepseek-v4-1-flash-1017` | 1M | none / low / high / max |
| `ministral-3-{14b,8b,3b}-25-12` | 256K | — |
| `codestral-25-08` / `codestral-latest` | 256K | — |

`mistral-large-2512`、`devstral-2512`、`mistral-medium-2508` は初期状態で非表示になっており、必要に応じて一覧から有効化できます。

## 使用量パネル

入力欄ツールバー（OpenCode Go ピルの右隣）に `● Mistral` ボタンが追加され、クリックすると以下の情報を確認できます。

- 各使用枠の消化率、使用量 / 上限、リセットまでの残り時間
- プリペイド残高と当月の API 利用額
- 手動更新ボタンと最終更新時刻

ツールバー上のボタンには、`Vibe`・`monthly`・`plan` を含むラベルを優先して最初に見つかった使用枠が表示されます。タブがバックグラウンドにある間はポーリングを一時停止し、フォアグラウンドに戻ると即座に更新します。

> **基本は API キーだけで OK**：使用量は `api.mistral.ai/v1/billing/budget` から保存済みキーで直接取得するため、追加設定は不要です（Vibe・API 月次予算の消化率とリセット日時を表示）。
>
> **Cookie が必要になるのは？** キーに請求情報の参照権限がない場合（403 エラー時）のみ、以下の手順で管理サイトの Cookie をフォールバック設定します：

1. [Mistral Admin](https://admin.mistral.ai/organization/usage) にログインします。
2. ブラウザの DevTools → Network を開き、`admin.mistral.ai` 宛ての任意のリクエストから `Cookie` ヘッダー全体をコピーします（`ory_session_*` が必須です。`csrftoken` が含まれている場合は `X-CSRFTOKEN` ヘッダーも自動付与されます）。
3. **Settings → Mistral Pro → Advanced** に貼り付け、**Set cookie** を押します。

Cookie を使う場合は `GET /subscription`、`GET /api/billing/v2/usage?month=&year=`、`GET /api/billing/credits` の 3 つのエンドポイントを個別に呼び出します。一部が失敗しても他の項目はそのまま表示されます。セッション切れでログイン画面へリダイレクトされた場合は、Cookie の再設定を促すメッセージが表示されます。

## リクエスト処理とフェイルオーバー

`llm` サービスから渡されたメッセージはアダプター側で OpenAI 互換形式に変換され、`https://api.mistral.ai/v1/chat/completions` へ POST されます。返却された SSE ストリームを 1 行ずつパースし、DSH の `StreamChunk` として出力します。過去の assistant メッセージに含まれる reasoning は、Mistral API の仕様に合わせて `thinking` チャンクとして再送されます。

アカウントのフェイルオーバーは、ストリームの出力が始まる前にのみ行われます。

- 401 / 403、429、上限到達、キーの未設定・形式不正が発生した場合は次のアカウントへ切り替え、失敗したアカウントはメモリ上で 300 秒間クールダウンに入ります。
- テキスト・推論・ツール呼び出しのいずれかがすでに出力された後は、複数アカウントの応答が混ざるのを防ぐため切り替えを行わず、そのままエラーを返します。

## 設定項目

- **Accounts**: ヘッダーのチップに接続状態とアカウント数を表示。各アカウント行に有効スイッチ、API キー入力（保存して有効化）、疎通テスト、並び替えを配置。追加は全幅の破線ボタン。
- **Models**: カードヘッダーにモデル数を表示。検索欄と「表示中のみ」スイッチを並べ、各行でコンテキスト長・最大出力・既定の推論強度を展開。
- **Advanced**: 折りたたみパネルに自動フェイルオーバー、クールダウン、タイムアウト、カタログ更新、出力上限、プロキシ、ボタンの表示モード、更新間隔、任意の Cookie フォールバック

![Mistral Pro 設定画面](docs/images/settings-ja.png)

設定の変更はすべて即座に反映され、プラグインの再起動は不要です。

## 診断用ルート

<details>
<summary>状態確認・トラブルシューティング用の読み取り専用ルートを表示</summary>

| ルート | 内容 |
| --- | --- |
| `/plugins/dsh-mistral-pro/health` | アカウント設定の有無、登録済み provider、モデル数 |
| `/plugins/dsh-mistral-pro/meta` | 現在有効な usage / advanced / accounts 設定 |
| `/plugins/dsh-mistral-pro/models` | モデルカタログ、表示状態、上限値、推論設定 |
| `/plugins/dsh-mistral-pro/usage?account=&force=1` | 集約された使用量スナップショット |
| `/plugins/dsh-mistral-pro/test?account=` | 指定アカウントでの `/v1/models` 疎通確認 |
| `/plugins/dsh-mistral-pro/refresh` | モデルカタログの即時更新 |
| `/plugins/dsh-mistral-pro/settings` | 設定の名前空間と revision |

</details>

## データとプライバシー

- チャット内容は設定した Mistral エンドポイントにのみ送信されます。
- モデルカタログの取得時は API キーと `User-Agent` のみを送信し、会話内容は一切含みません。
- 使用量の取得は `admin.mistral.ai`（変更可）に対してのみ行われ、登録した Cookie が使用されます。
- API キーと Cookie はホスト側のクレデンシャルストアに保管され、ブラウザ側には「設定済みかどうか」のみが返されます。

## 制限事項

- `/v1/billing/budget` と管理サイトの使用量 API は非公開仕様です。フィールド名で読み取っているため、上流の構造変更で一部の枠が表示されないことがあります。
- Mistral の公開 API には `x-opencode-session` に相当するセッションキャッシュ用ヘッダーがありません。
- フェイルオーバーによるアカウント順位の繰り上げはメモリ上でのみ保持され、プロセス再起動時には設定順に戻ります。
- 画像入力には DSH の `attachments` サービスが必要です。利用できない環境ではプレースホルダー文字列に置き換わります。
- プロキシ機能はホスト環境で `undici` を解決できる必要があります（解決できない場合はエラーを返します）。
- 設定画面の UI 表記は現在英語と中国語のみ対応しており、日本語環境では英語表示にフォールバックします。

## 開発・テスト

```sh
node --test test/      # 20 ケース
node --check index.js  # client.js と lib/*.js も同様
```

テストはローカルのモック HTTP サーバーで Mistral の SSE ストリームと管理サイトを再現するため、外部通信や枠の消費は発生しません。

## コントリビューター

- [Martin Piñeiro](https://github.com/martin-p21): 0.1.3 → 0.1.8 のストリーミング堅牢化とパートナーモデル修正。

## License

MIT · by 01NGVI-QINGYI
