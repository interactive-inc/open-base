# API Schema

業務用の画面はこのリポジトリで保守しない。クライアントはHTTP APIかリモートMCPへ接続し、CLIはAPIのルートの型を参照する。独自のSDKは公開しない。サインイン、招待の登録、デバイスの承認、人が行う業務の判断にだけ専用の画面がある。

## 認証

- 人は配備ごとに選んだパスワード、パスキー、OIDCのいずれかでサインインする。CLIとMCPはデバイス認証のセッション、他のサービスは機械用の資格情報か外部の access token を使う。詳細は[[features/system/identity|認証とアカウント]]。
- 入口では接続先のorigin、Access、専用の接続資格を確かめ、[[features/system/connection-profiles|接続方式]]ごとに有効な入口を限る。
- リモートMCPはステートレスな Streamable HTTP を使い、POST ごとに Bearer トークンを検証する。ブラウザの Cookie やローカルファイルは使わない。[[setup|ローカル MCP]] は標準入出力で通信し、CLI のセッションでローカル API を呼ぶ。
- 同じ Cloudflare アカウントの Worker からは、[[service-binding|Service Binding]] で利用者本人として API を呼び出せる。

## エンドポイント構造

- 画面とAPIは同じホストで、APIは `/api` の下に置く。
- 先頭の区間は機能を探す分類（コードの境界の名前とは別）、次はリソース。動的な区間は単数の対象名にし、識別に使うコード、版、slugが重要ならその名前を使う。たとえば `/api/work/tasks/:task` は担当者に依頼した作業、`/api/work/routines/definitions/:slug` は繰り返し行う業務の定義を表す。
- ルートのファイル名は公開URLから `/api/` を除いてドットでつなぐ。`_index` と先頭に `_` のある区間はURLに含めず、末尾の `_` は取り除く。丸括弧は省略できる区間、末尾の `$` は残りのパス、角括弧は文字のエスケープに使う。同じメソッドとパスの重複は生成時に拒否する。
- 台帳型の業務は、GETで一覧、検索、履歴を返し、POSTで作成と変更を受ける。変更には識別子、期待する版、理由を含め、`Idempotency-Key` ヘッダーにUUIDを付ける。再送には同じ内容とキーを使う。

## 旧 URL からの移行

分類の変更前から HTTP API を直接呼んでいる場合は、次の接頭辞を置き換える。保存済みの ID と版は変わらない。機能キー、権限キー、MCP ツール名の変更は `CHANGELOG.md` にある。

- 評価は `/api/company/reviews` から `/api/talent/reviews` へ変更。
- 取引先は `/api/sales/customers` と `/api/party/counterparties` から `/api/external/counterparties` へ変更。
- 連絡先は `/api/party/contacts` から `/api/external/contacts` へ変更。
- 商品は `/api/sales/offerings` から `/api/catalog/offerings` へ変更。
- 現場アプリは `/api/operations/apps` から `/api/app/collections` へ変更。

## エラー

- 入力の誤りは400、認証の欠如は401、権限の不足と機能の無効は403か404、版の競合と参照先の不整合は409を返す。409では読み直してから変更を確かめる。
- 監査を記録できないとき、会社のタイムゾーンや承認の手続きなどの必須の設定が欠けているとき、外部の参照先が応答しないときは503を返し、内容を開示しない。
- 人の判断を判断の画面以外から送ると、何も記録せず403と判断の画面のURLを返す。

## 検証

- ルートを変えたら型付きクライアント用と実行用のアプリを再生成する。
- 接続方式の試験では、署名、宛先、期限、通常経路と専用経路の取り違え、CLIのデバイス認証、アカウント停止後の拒否を確かめる。外部の認可サーバーとの接続と、配備側の経路制御は配備ごとに確かめる。
