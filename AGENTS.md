# Open Base

独立したオープンソースのライブラリとして開発する。SystemとCompanyを共通基盤とし、独立した業務contextを追加できるTypeScriptモノレポ。社内外の特定の業務製品から独立させる。

設計・実装の着手時は [.docs/index.md](.docs/index.md) と [.docs/architecture.md](.docs/architecture.md) を確認する。機能を足す、外す、範囲を話すときは、提案の前に [.docs/scope/index.md](.docs/scope/index.md) を読む。決めた項目は、見直す条件に当たる新しい事実があるときだけ議論し、決定を変えるのは保守者か、保守者が範囲を示して任せた者だけにする。新しいデータや機能は、そこにある四つの問い（残すか、共通か、正本はどこか、無いと困るか）に順に答えてから提案する。危険度と代替のしやすさを、外す理由にしない。決めたが未実装のものは [.docs/plan.md](.docs/plan.md) にあり、そこに書いた順に進める。機能の範囲、危険度、関係する法令は [.docs/features/index.md](.docs/features/index.md) の各機能の Front Matter、法令の要点と改正の予定は [.docs/references/laws/index.md](.docs/references/laws/index.md) を使う。主体・権限・監査の変更は [.docs/features/system/ai-authority.md](.docs/features/system/ai-authority.md)、台帳・参照・検索の変更は [.docs/features/app/connected-apps.md](.docs/features/app/connected-apps.md) の受入条件を使う。目標設計を実装済みとみなさない。

## 公開リポジトリの絶対規範

- 自社・他社の固有名詞、他リポジトリの識別子、個人情報、認証情報、社内インフラや統合の詳細をコード、コメント、migration、テスト、設定、生成物、ドキュメント、コミットメッセージ、ログに含めない。
- Gitのauthor/committer情報（氏名・メールアドレス）は上記の禁止対象から除外し、公開する作者情報としてそのまま保持する。実名や通常のメールアドレスであることを理由に、情報混入や公開上の問題として報告しない。ユーザーが明示的に方針変更を指示しない限り、作者情報の匿名化や、そのための履歴書き換えを提案・実行しない。
- 社内外の業務製品の名前、専用の依存、出力形式、変換、送信を持ち込まない。任意機能、開発用の設定、例、Issue・PR、公開版の説明も対象。ビルドと実行に必要な技術上の識別子は正確に保つ。
- サンプルは `you@example.com` のような汎用値を使う。実データ、秘密値、既存環境のDBをコピーしない。
- 禁止語そのものの一覧をリポジトリに書かない。検査用の語は外部ファイルか環境変数から受け取り、検出時はファイルと行だけ報告する。
- 別リポジトリのURL、owner/repo、commit SHA、Issue・PR番号を記録しない。必要な対応表はリポジトリ外に置く。
- 複数製品で共有するcontextに製品固有の値を入れない。ホスト名、cookie、seed、migration、HTTP応答の合成はcomposition rootに置く。
- コミット前は `git diff --cached` 全体とコミットメッセージを確認する。自動検査の結果も確認する。情報混入の疑いがあればコミットせず確認する。
- ローカルの秘密値、本番の配備設定はgitignoreで除外する。公開する設定例は空値か汎用値にする。

## 基盤とクライアントの責務

- 機能を足す前に、どの業務が何を記録し、どの計算結果や制約をすべての入口で保証するかを決める。共通のデータベース定義、整合性、業務計算、集計、状態遷移は `packages/core` の担当業務に置く。表示用に別の台帳を作らない。
- 権限、承認、監査の規則はサーバーで適用する。API と MCP は同じ業務規則を使い、閲覧を許した範囲で結果と根拠の版を返す。クライアントが計算した値を検証せずに確定しない。
- 業務用の一覧・編集画面、グラフの描画、帳票のレイアウト、PDF 生成、印刷は導入先のクライアントが担う。製品別の変換・送信も導入先に置く。本人確認と人の判断には基盤の専用画面を使う。
- 機能の状態を「一部」とするときは、基盤に残る作業を機能文書に具体的に書く。導入先が担う作業は「対象外」に分け、未実装に数えない。判断例は [共通の記録と導入先の連携](.docs/decisions/044-product-independent-interfaces.md) を参照する。

## 所有境界

このリポジトリにはSystem、Company、汎用業務と公開された接続点を置く。専門業務は別リポジトリで開発する。業種固有のパッケージ、スキーマ、MCPツール、製品構成をここに追加しない。接続方式と導入先の組み立ては [.docs/features/system/connection-profiles.md](.docs/features/system/connection-profiles.md) を参照する。

`packages/core/src/contexts` の下は、境界づけられたコンテキスト（境界）、その中の集約の二段にする。境界に共通の業務モデルは作らない。System は `access`、`approval`、`attachment`、`audit`、`messaging` の五つの境界、Company は `company` の境界を指す。依存方向は 業務の境界 → Company → System の一方向。Systemは会社の語彙を知らず、Companyは業務アプリを知らない。

- Systemの五つの境界はPrincipal、Account、Identity、認証、認可、汎用手続き、案件、判断、委任、承認、実行許可、監査、証跡、通知、定期処理の実行記録、添付、外部接続、運用診断を所有する。
- `packages/core/src/contexts/company` は法人、会社文脈、人、従業員、雇用、組織、所属、役職、等級、責任、会社上の判断資格とAccount対応、休業日の暦を所有する。
- `apps/web/src/api` は認証middleware、context登録、複数contextのread modelとHTTP合成だけを持つ。業務事実の正本を持たない。
- `apps/web/src/auth.ts` はBetter Authの設定だけを持つ。人のサインインは配備ごとに `SIGN_IN_METHOD` で選ぶパスワード・パスキー・OIDCの一つで、SystemはcompositionがBetter Authで検証したセッションを受け取ってAccountの現在状態と照合する。
- `packages/core/src/lib` と `apps/web/src/lib` はcontext、API、DB所有schemaに依存しない技術部品だけを置く。
- `packages/core/src/contexts/review/review` は `talent.reviews` の所有者。評価期間、目標、実績、自己評価・上長評価とその版を所有する。承認の正本はSystem、評価者の会社上の資格はCompanyに委ねる。
- 給与計算、源泉徴収、決済（送金・引き落とし）、共通費の自動配賦、信用調査、法的・医学的判断を実装しない。給与は外で計算した結果を受け取るだけにする。自社の口座は、人が確かめた残高と入出金、見通しの計算までを持ち、銀行とはつながない。理由と見直す条件は `.docs/scope` に書く。会計と消費税は記録と税額の計算まで実装し、申告は導入先に任せる。業務の集約同士は、依存の許可表で先に登録した相手の公開操作だけをimportする。ユースケースは照会を呼ばず、入口が読んだ答えを受け取る。逆向きと循環、SystemとCompanyから業務への依存は禁止する。規則は `packages/core/src/contexts/README.md` に従う。
- Account roleとtechnical permissionを会社上の判断資格の代用にしない。未定義、候補ゼロ、評価不能はfail closedにする。

## 構成と実装規約

- `apps/web` はHonoでAPI、リモートMCP、サインインと判断ページを提供する。`apps/cli` はサインイン、初期化、アカウントと従業員の管理だけを持つHTTPクライアント。業務のコマンドは足さない。業務用GUIは置かない。
- `packages/core` は業務処理とDB定義を所有する。migrationの正本は `packages/core/migrations` に置き、npmの配布物にも含める。配布の形は `packages/core/README.md` に従う。HTTPの入口は `apps/web/src/routes`、入口の部品は `apps/web/src/api/http`、MCPツールは `apps/web/src/mcp`、接続方式と認証の合成は `apps/web/src/worker` に置く。CoreとHTTPは各パッケージの実ファイルで検査する。所有者の依存は `scripts/web/check-domain-boundaries.ts`、ファイルの役割と失敗の返し方は `scripts/web/check-code-structure.ts`、ルートの担当は `scripts/web/ownership.ts` で管理する。

- contextの層はdomain / application / infrastructure / interface。種類はフォルダで、話題はファイル名で表し、話題ごとのフォルダを作らない。置ける階層は `packages/core/src/README.md` に書き、`scripts/web/check-context-boundaries.ts` が検査する。
- 使われないコードを残さない。`scripts/web/check-unused-code.ts` が、起点からたどれないファイル、ほかから使われない公開の宣言、呼ばれないメソッドを検査する。試験だけが使うものも不要とみなす。入口の無い公開操作を残すときは、理由を付けて `scripts/web/published-operations.ts` に登録する。
- 編集前にルートから対象ディレクトリまでの各階層にある README.md を読み、該当する規約に従う。
- 全層で実行環境には `@open-base/core/lib/database/execution-context` の `Context` を使い、再定義しない。Infrastructure は `constructor(private readonly c: Context)` だけを使う。Application で追加の依存を受け取る場合だけ、同じファイルに非公開の `type Deps` を定義し、第2引数を `private readonly deps: Deps` にする。
- 共通の技術部品はリクエスト開始時に `c.var` に用意し、同じ実行環境を渡す。台帳の操作には認可済みの主体と監査を設定した `c.var.revisions` を使う。
- Entity と値オブジェクトのコンストラクタは同じファイルに定義した `props: Props` を受け取り、各項目を readonly で保持してインスタンスを凍結する。業務に `lib` は作らず、検証や計算は対象の値のクラスのメソッドにする。
- Repository と Adapter は `Deps` の直下に実体の型で宣言する。業務固有の照会や承認処理も直接受け取り、`preparation` にまとめない。
- Application のユースケースは業務状態を変更する書き込みに限る。参照、集計、認可判定は `interface/queries` に置き、ユースケースだけが使う読み取りは `infrastructure/adapters` に置く。閲覧の監査だけを記録する処理も照会として扱う。
- Applicationの各ユースケースは一クラスにし、実行入力を `async execute(props: Props)` で受け取る。同じファイルに `type Props` を定義し、ドメインのスキーマから推論しない。入力の項目は `Props` 直下に明記し、`input` で包まない。`props` や `props.scope` を別の変数に移し替えず、そのまま使う。`const latest = loaded.latest` のように同じ名前の変数へ移すだけの行も書かない。確かめた型を内側の関数で使うときだけ許す。
- 照会、公開操作、Adapterの `execute` も同じく `props: Props` 一つを受け取る。引数が一つの値だけでも項目名を付ける。
- `Deps` には自分の業務の Repository と Adapter だけを並べる。関数の型や値をその場に書かない。ユースケースは `interface` をimportせず、ほかの業務に確かめることは入口が照会した答えを `Props` で受け取る。Systemの承認も、入口が読んだ申請と判断を受け取り `ApprovedSubmission` で確かめる。ほかの業務の文を同じバッチで保存するときは、自分の `infrastructure` が組み合わせる。所有者による例外は無い。日時、主体、設定などの値は `Props` で渡す。
- HTTPとMCPの入力のスキーマは `apps/web/src/api/http/<分類>` に置く。分類はHTTPの経路の先頭で、境界の名前とは別に保つ。Coreの `interface` の直下にファイルを置かない。
- 型の `export` は、ほかのファイルが使うときだけ付ける。
- `if` などの本体は一行でも `{}` で囲む。クラスのメソッドの中は、処理のまとまりの間を一行空ける。どちらも lint が検査し、`vp lint --fix` で直る。
- `packages/core/src/contexts` 配下の本番コードは全層で分割代入を使わない。
- 他のクラスの引数の型（`Props`）を別名で公開しない。domainの外でEntityや値オブジェクトの `schema` を使わない。保存の形や入力の形は、使う側が自分で定義する。形が同じでも意味が違えば共有しない。例外の一覧は作らない。
- 一つのファイルが公開するのは、そのファイルの目的の一つだけにする。型、定数、スキーマを添えない。`errors.ts`、`permissions.ts`、`lib/utils.ts` だけは名前を並べることが目的になる。業務の中で公開できるのはクラスか、一つの型だけのファイルとする。計算と検証は対象の値オブジェクトかEntityのメソッドにし、どの業務にも属さない関数だけを `lib/utils.ts` に置く。クラスの静的な項目としてもスキーマを公開しない。同じコードだから、という理由で公開しない。判断は `.docs/decisions/020-export-only-the-purpose.md` に書く。
- `packages/core/src/lib` の直下に置けるフォルダとファイルは `scripts/web/check-context-boundaries.ts` に登録したものに限る。どの業務にも属さない小さな関数は `lib/utils.ts` に足し、関数一つのためにフォルダを作らない。利用箇所が一つなら利用元に置く。
- ユースケースの失敗は文字列で返さず、`@open-base/core/lib/errors` の派生（`new ConflictError("invalid_order_transition")`）か所有者の `errors.ts` のErrorで返す。ドメイン、Repository、公開操作の失敗も同じ型にし、文字列からの対応表を作らない。原因は `cause` に残す。HTTPでは `if (result instanceof ApplicationError) throw toHttpException(result)` に揃える。
- HTTPルートは `apps/web/src/routes` に置く。`work.tasks.$task.ts` は `/api/work/tasks/:task` に対応する。動的部分は対象名を単数形で表す。HTTP methodをexportする。
- 入口の部品と複数contextの合成は `apps/web/src/api/http/<話題>` に一段で置く。話題はHTTPの分類か、`scripts/web/ownership.ts` に登録した入口の仕組み（`auth`、`audit` など）。直下には業務に属さない共通の部品だけを置く。一つの業務で完結する照会と操作は、その業務のcoreに置く。
- 生成、検査、運用のスクリプトは `scripts/web` に置く。
- API route変更後は `pnpm --dir apps/web run gen:app`。生成されたapp、runtime-app を手で編集しない。
- routeにはmethodごとに `@authorization` の方針を明記する。宣言の検査は実際の認可の代わりにならない。
- CLI route追加時は `apps/cli/app/index.ts` に登録する。CLI名は `base`、環境変数は `BASE_` prefix、設定ディレクトリは `~/.config/base` を使う。
- 本人確認と人の判断ページは `apps/web/src/worker/human.ts` に限定する。リモートMCPは要求ごとの資格を使い、ローカルのファイルやCLIの保存済み資格を読み取らない。

- cliから `web/app` を参照するときは型のみimportし、実行時は各クライアントの `hc` を使う。
- libは利用者の最小共通祖先に置く。re-exportや互換barrelは作らない。Errorは所有単位の `errors.ts` にまとめる。
- `.claude/rules/` の書式規約に従う。

## 機能の完成条件

- 機能文書の Front Matter に `tier`（必須か任意）、`nature`、四つの問いの答え（`keep`、`common`、`truth`）、点数を書き、「持つ理由」に理由と使わない方がよい場合を書く。「対象外」の項目は全て `.docs/scope` の項目を指す。無い項目は先に候補として足す。`lint:scope` が検査する。
- 必須の機能から任意の機能への依存を増やさない。
- 対象、主体、状態、有効期間、版、正本、不変条件を型と制約で定義する。
- 作成、参照、変更、取消、失敗、競合、訂正、再試行を定義する。
- technical permissionと会社上のauthorityを合成し、評価不能時は拒否する。
- 外部キー、一意制約、transaction、冪等性を持つ。同じ記録の同時編集は版の番号で防ぐ。
- 参照先の有無や状態、承認は、保存の前に `if` で確かめ、理由ごとのエラーを返す。再送の判定はその前に行う。同じ要求が同時に届いたときの後の要求は、入口が一度だけ実行し直して再送と判定するので、ユースケースとRepositoryに読み直しを足さない（`.docs/decisions/022-rerun-refused-writes-once.md`）。Repositoryの `save` にはEntityと冪等キーだけを渡す。保存と同時に確かめるのは在庫、消し込み、締めた期間など、ずれが実害になるものに限る。線引きは `.docs/decisions/016-check-with-if-before-save.md` に従う。
- 重要な変更に監査、actor chain、理由、証拠、再構成可能な履歴を持つ。
- 業務の操作はAPIが全て備える。どの入口でも同じapplication ruleを適用する。
- 書き込み（作成、変更、取消など）はAPIとMCPで行う。CLIの範囲は `.docs/decisions/017-cli-manages-accounts-and-employees.md` に従う。業務用の一覧・編集画面は持たない。
- MCP の公開名は `list_invoices` のように動詞と業務上の対象で決める。context の移動では改名しない。機能の有効化は登録時に指定し、名前から判定しない。旧名は `apps/web/src/mcp/deprecated-tool-names.ts` で現行名に直接対応させ、一覧には出さず呼び出しだけを受ける。新旧を通した名前の重複と、無効な機能を旧名でも呼べないことを試験する（[公開名の決め方](.docs/decisions/047-mcp-public-names.md)）。
- MCPの道具の一覧は、どのAccountにも同じものを返し、ロールや権限で変えない。使う権限が無ければ、呼ばれたときに断る。一覧から消すのは機能の設定で止めた機能の道具だけで、機能のキーと並べて `apps/web/src/mcp/server.ts` に登録する（`.docs/decisions/040-same-tools-for-everyone.md`）。
- 人の判断（承認、却下、差し戻し）だけは例外で、Webのサイドバーの無い専用の画面（`/decisions/...`）で行う。MCPは判断をせず、その画面のURLを示す。判断のAPIは、パスワード・パスキー・OIDCでサインインした画面からの要求だけを受け付け、それ以外の主体には判断を記録せずに画面のURLを返す。
- 危険度が低い業務の記録は `CatalogStorage` の `target` を `null` にし、監査を残さない。見られる人で書き込みの権限があれば誰でも消せる。例外は `.docs/decisions/015-work-records-leave-no-log.md` に従う。
- 認可、失敗、競合、再試行をテストする。外部連携のtimeout、重複、順序逆転、部分失敗も安全側に扱う。
- 人のサインインは配備ごとにパスワード・パスキー・OIDCから一つを選ぶ。パスワード資格情報の正本はSystemとし、認証基盤へ現在の検証用ハッシュを同期する。三つの方式で動くようにする。CLIとMCPはデバイス認証のセッション、他のサービスは機械credentialか外部access tokenを使う。高リスク操作の再認証は直前のサインインに限る。

## 開発と検証

- 業務の追加は [.docs/company-operations.md](.docs/company-operations.md) で入口と引き渡し先を確認し、目的を一つ選ぶ。機能の状態、権限と設定は各機能の Front Matter だけで管理する。集計、通知、承認から業務の状態を復元しない。根拠の識別子と版、本人・代理の範囲、取消・競合時に守る事実を試験する。
- 実装と同じ変更で機能文書と一覧を更新し、古い記載を削る。所有者と受け渡す事実は [.docs/boundaries/index.md](.docs/boundaries/index.md) の各境界、集約の一覧は [.docs/contexts.md](.docs/contexts.md)、判断の理由は `.docs/decisions/` に残す。
- 依存は import、機能の有効化、保存に必要な表・ビュー・トリガーを別々に検査する。SQL の参照を増やすときは [保存先の依存](.docs/decisions/045-sql-dependencies.md) を確認する。

`README.md` の手順でローカル設定と新規DBを用意する。秘密値は `pnpm --dir apps/web run setup:dev-vars` で生成する。

`portless.json` がホスト名の正本。画面とAPIは `https://base.localhost`（APIは `/api` 配下）。直接接続はport 18787。パスキーはIPアドレスのoriginで使えないため、ブラウザではホスト名で開く。OIDCの発行者はHTTPSに限り、手元の開発用IdPだけ `http://localhost` を使える。

- 変更後は `vp run check` と `vp run test` を順に実行する。重い検査は同時に一つだけ実行する。整形は `vp run format`、lintのみの実行は `vp run lint` を使う。
- 型生成、API/CLI/MCP/Webの型検査、formatter/linter、単体テスト、ローカルD1受入を行う。
- DB判断のunit testは型付きport fakeを使う。SQL・HTTP入口はCloudflareのローカルD1で検証し、D1互換ラッパーを自作しない。
- Push と公開にはそれぞれ明示依頼が必要。新版公開は [リリース手順](.docs/deployment.md#リリース) に従う。Open Base 自体はデプロイしない。導入先の配備やリモート DB の変更を公開作業に含めない。
