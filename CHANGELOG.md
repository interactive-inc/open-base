# Changelog

このプロジェクトの変更履歴です。バージョンはリリース日の暦日（`vYYYY.MM.DD`）で表します。手順は `.docs/deployment.md` の「リリース」を参照してください。

## 未リリース

## v2027.01.03.2 - 2027-01-03

- 定型業務の担当エージェントが最後に応答した時刻、期限、設定の反映状況を API と MCP で記録、確認できる。訂正後の実行結果も集計できる。共通構成では移行 `0179` を適用する。既存の業務で生存報告を使う場合だけ定義に `monitor` を指定する。
- Core から、作業の実行枠の管理、権限検査の集計、人と AI への一斉通知、役割別の予定工数の比較、保存した集計条件と実行時の公開範囲の判定を利用できる。
- 基盤が持たず、組み込む側が公開前に決めることを[導入先が用意するもの](.docs/adopter-responsibilities.md)にまとめた。不正アクセスの分析、通知、遮断は[導入先が持つ](.docs/scope/security-monitoring.md)。
- 固定資産の `rule_review` は `historical_rule_unconfirmed` を返さなくなった。1998年の少額の資産と一括償却資産の基準を、閣議決定の要綱、附則、判決で確かめたため。額と適用の日は変わらない。
- 契約の更新、先の日からの変更、先の日付の解約を記録すると、その日までの今の期間を請求できず、新しい額を効力の日の前に請求できた不具合を直した。請求、受注、購買、ソフトウェアの契約は、最新の版ではなく、対象の日に効いている条件を確かめる。表の変更は要らない。
- [会社の記録の始まりから終わり](.docs/lifecycles.md)を段階の表にまとめ、架空の三社の一年を空のDBから動かして、帳簿と判断の根拠を照らす試験を足した。
- 購買と経費の仕訳の下書きで、控除できる消費税を仮払消費税へ分けられる。`PURCHASE_JOURNAL_ACCOUNTS` と `EXPENSE_JOURNAL_ACCOUNTS` に `tax=180` のように科目を足した配備だけで動き、足さなければ今までどおり税込。登録の無い相手からの仕入は、経過措置の割合だけを分ける。
- 売上の計上を作っていない案件は、交付した請求書の額で実績の利益を答える。`revenue` に `invoiced_minor` と `actual_source` を足し、実績を答えられない理由に `actual_revenue_missing` と `invoice_return_unallocated` を足した。
- 請求書、入金、経費を取り消すと、まだ計上していない仕訳の下書きも一緒に取り消す。計上済みの仕訳の逆仕訳は、元の日の期間を締めていれば、会社の今日の日付で作る。
- 仕訳の計上の承認を下書きを記録した人以外が申請していたときは、`journal_approval_invalid` ではなく `journal_applicant_not_preparer` で断る。下書きの訂正は、前の版から指していた案件を見られない人でもできる。範囲を絞った案件に経理を入れ忘れても、起きた仕訳を計上できる。
- 購買の明細の単位が在庫の品目と違うときは、`purchase_item_unavailable` ではなく `purchase_item_unit_mismatch` で断る。Coreを直接呼ぶ導入先は、`AreInventoryItemsUsable` の代わりに `ReadInventoryItemFault` を使い、`RecordPurchase` へ `areItemsUsable` の代わりに `itemFault` を渡す。

## v2027.01.03 - 2027-01-03

- 前版 `v2027.01.01.4` から共通構成を更新する場合は、`0159` から `0178` までの移行を順に適用する。目標管理と評価を使う場合や、機能を `all` で有効にしている場合は、更新前に下記の設定変更を確認する。
- 購買の契約内承認省略は、契約の改定、取消、同時発注を含めて累計で判断する。支払依頼から購買の実績を、売上の月別集計から仕訳の収益を照合できる。署名記録に取引日、金額、取引先による検索を加えた。
- 案件の担当者を指定して、工数や関連する記録も含めて公開範囲を絞れる。指定のない既存案件の公開範囲は変わらない。責任者が退職した後も再認証した管理者が引き継げる。
- 在庫の引当、出荷指示、出荷、解除を記録し、ロット、有効期限、製造番号ごとに残数を確認できる。既存の入出庫は番号なしで扱う。
- 退職時にアカウント、権限、委任、貸与品と利用枠を点検できる。予約した異動の発効直後に旧部署の権限が残る問題と、再雇用で前の委任が使える問題を修正した。アカウントとの対応を解除するときも、当人が任せた委任と受けた委任を終了する。
- 購買、経費、仕訳の明細に、費用を負担する案件と部門を付けられる。購買の明細は在庫の品目と税の区分も指せる。部門の試算表と予算の実績は、行の部門で数える（[判断の記録](.docs/decisions/049-put-projects-and-departments-on-lines.md)）。
- 購買の検収と支払から仕訳の下書きを作れる。`PURCHASE_JOURNAL_ACCOUNTS` を設定した配備だけで動く。購買を指す入庫は、受け入れた数を超えると `inventory_purchase_quantity_exceeded` で断る。明細が品目を指さない購買は今までどおり。
- 案件と商品の採算を読める（機能キー `profitability`、権限 `profitability:read`・`profitability:write`、前提は `project`）。受注、売上の計上、購買、経費、標準の時間単価を掛けた工数から利益を計算し、足りない事実があれば理由を返す。
- 外の仕組みが計算した給与の結果を受け取れる（機能キー `payroll`、権限 `payroll:read`・`payroll:read_own`・`payroll:write`）。計算と支払はしない。
- 文書を、責務、会社の地図、境界、範囲の判断を軸に組み直した。何を実装し、何を実装しないかは[範囲の判断](.docs/scope/index.md)に一件ずつ理由と見直す条件を書き、各機能には必須と任意の区分、点数、持つ理由と使わない方がよい場合を書いた。
- 責務の線を[四つの問い](.docs/decisions/055-four-questions-for-scope.md)で決め、全ての機能と範囲の判断に当てた。通報と相談の窓口の区分を任意から必須に直した。初めの有効・無効は変わらない。
- Coreのフォルダを[38の境界](.docs/boundaries/index.md)で分け直した。`@open-base/core/accounting/invoice/...` は `@open-base/core/billing/invoice/...`、`@open-base/core/system/identity/...` は `@open-base/core/access/identity/...` になる（[一覧](.docs/contexts.md)）。フォルダの再編だけで移動したファイルは前の経路も使える。この再編に伴う表、HTTPの経路、権限と機能のキー、MCPの名前の変更やデータ移行はない。
- 目標管理と評価を初めは無効にした。使い続ける導入先は `ENABLED_OPT_IN_APPS` に `review` を足す。`DISABLED_DEFAULT_APPS` は効かなくなった。
- `ENABLED_OPT_IN_APPS=all` は、漏れたら取り消せない記録を持つ業務（`health`、`committee`、`accident`、`payroll`、`cash`、`bank-account`、`screening`、`whistleblowing`）を有効にしなくなった。使い続ける導入先は `all,health` のように名前を並べる。
- MCPの `tools/list` は今の名前だけを返す。非推奨の旧名は一覧に出ないが、呼び出しは今までどおり受ける。一覧に無い名前を呼べないクライアントは、[今の名前](apps/web/src/mcp/deprecated-tool-names.ts)へ移す。
- Coreから `chat/conversations` を外した。メッセージの入力の検査は導入先が持つ。
- `AuthorizeCollectionAccess` は `companyBusinessDate` の代わりに、入口が求めた会社の日付 `businessDate` を受け取る。
- 範囲の判断を確かめる `lint:scope` と、境界の間の依存を確かめる検査を `check` に加えた。
- 請求書は請求の予定を、ファイルは案件を、Coreの中で直接使わなくなった。Coreを直接呼ぶ導入先は、`RecordInvoice` に `billing`（予定を使わなければ空の配列）、ファイルを記録、付ける、消す、読む操作に `hiddenProjectIds`（本人に見せない案件を選ぶ問い合わせ）を渡す。`BuildIdentityAttachment` と `AuthorizeIdentityAttachment` の経路は `system/attachment` から `access/identity` に変わった。互換経路の `system/identity` も使える。HTTP、MCP、表は変わらない。
- 外が正本の記録（取引先の口座、社外の組織と人物、社用車、ソフトウェアの契約）の版に、何でいつ確かめたかを `verification` として残せる。役員等の任期は、登記で確かめた日を `registryCheckedOn` に残す。どれも省け、前の記録は確かめていないものとして読む。表の変更は要らない。Coreを直接呼ぶ導入先は、`RecordBankAccount`、`RecordOrganization`、`RecordPerson`、`RecordLicense` に会社の今日を `today` で渡す。
- 自社の口座、確かめた残高、入出金を記録し、残高の照合と資金の見通しを読める（機能キー `cash`、権限 `cash:read`・`cash:write`）。初めは無効で、`all` でも有効にならない。送金と銀行への接続は持たない。`0178` の移行が必要。[38番目の境界](.docs/boundaries/cash.md)として足した。
- 在庫の評価に、期間に出庫した数量と原価 `issued` を加えた。
- DBの大きさを毎時測って運用監視に残し、`DATABASE_SIZE_WARNING_BYTES`（既定は80億）に達したら警告する。
- 案件、採算、給与の結果には、`0174` に続けて `0175` から `0177` の移行が必要。`0175` は計上済みの仕訳の明細を一度書き直し、購買、受注、経費の最新の版から集計用の表を作る。明細が多いDBでは、利用の少ない時間に流す。案件は前の記録に推測で付けない。
- Coreを直接呼ぶ利用側は、`RecordPurchase`、`RecordExpense`、`RecordJournalEntry`、`RecordInventoryMovement` に増えた確認の答えを渡す。`DeleteInventoryItem` には `isReferenced` を渡し、`DeleteClientProject` の `isReferenced` には購買、経費、仕訳、時間単価の答えも含める。
- Coreを直接呼ぶ利用側は、`ReplyToFeedback` と `ChangeFeedback` に、報告した人への通知を組み立てる `prepareNotice` を渡す。共通構成と同じ通知は `FeedbackNotificationAdapter` で作り、知らせない導入先は空の配列を返す。従業員の付いていない利用者の処理から案件を読めない問題を直した。導入の前に済んだ発注を取り込むときは、`PurchaseEntity` に `isPriorOrder` を渡すと契約の残額を確かめない。HTTP、MCP、表は変わらない。
- [一年間の取引と人事の試験](.docs/business-year.md)と[復旧後の照合](.docs/recovery.md)を追加した。更新には `0159` から `0162` の移行が必要。過去の署名に取引条件の記録がない場合は未登録として扱う。
- 前日の退勤を忘れても当日の出勤を記録できる。勤務の重なりが解消するまで締めを止め、開始後の勤務予定の変更と取消には承認を求める。月計で未確定の勤務を確認し、長時間勤務の本人通知を別に記録できる。
- 受注明細ごとに引当と出庫を照合する。適格請求書の交付時は売上日ごとの登録期間を、支払依頼では取引先と口座の版を確認する。課税期間を短縮した場合も、未登録先からの対象仕入れを年または事業年度で集計する。
- MCP の `get_my_workday` で自分の判断待ち、作業、未読数をまとめて確認できる。閲覧できない項目と未処理がない項目を区別する。[小さな会社で使い始める](.docs/small-company.md)に手順をまとめた。
- 共通構成では `0162` の後に `0163` から `0174` までの移行が必要。従業員の識別子を使う台帳の[移行と検証](.docs/implementation-review.md#既存の記録を移すとき)と、健康記録の消去や月別売上の仕訳案を使う場合の[追加設定](.docs/deployment.md#承認と運用の設定)を確認する。

## v2027.01.01.4 - 2027-01-01

- MCP ツールの公開名を `list_invoices` のように動詞と業務上の対象で統一した。旧名でも同じ条件で呼び出せる。`tools/list` で「[非推奨]」と表示されたツールは説明にある現行名へ移し、クライアントの許可設定も確認する（[新旧の対応表](apps/web/src/mcp/deprecated-tool-names.ts)、#232）。

## v2027.01.01.3 - 2027-01-01

- 部門別の試算表、税率別の集計、予算の版と組織別の比較を追加した。契約額と請求周期、固定資産と備品の重複、経費や請求の取消と仕訳の競合を検査する。定期契約の請求は開始日を基準に周期ごとに分ける。
- 一部受注と残額の予測、目標の配分、工程の依存、購買の分割受領と残量を同じ台帳で扱う。契約の承認は `CONTRACT_APPROVAL_PROCEDURE` で有効にする。
- 採用の回答期限、入社の引き渡し、候補者への開示、応募書類の保存と消去の承認を追加した。応募書類の受付には `RECRUITMENT_ERASURE_PROCEDURE` を設定する。保全中の書類があれば候補者の消去を止める。
- 株券の異動、役員の任期、規程の原本と周知先、健康の通知、通報・事故・本人請求の期限を記録、照会できる。運行計画・点呼・安全教育と確認の漏れを、車両と運転者に結び付けて調べられる。
- ライセンスの棚卸し、車両の満了と本拠別の台数、告知の役職指定と再通知の制限、資料の出典と照合状態による検索を追加した。現場アプリの定義変更は100件ずつ読み、一括で確定する。
- AI の書き込みを資格や委任の対象と期限で制限できる。監査担当者は操作の結果と、設定後に記録された時点の技術権限を調べられる。閲覧の監査や重大な変更の独立保管は任意で、設定は [.docs/deployment.md](.docs/deployment.md) にまとめた。
- 帳票の描画、PDF の生成と配布、利用先ごとの変換は導入先が担う。機能一覧の30件をこの分担に沿って見直した（#230）。

### 取り込む際の注意

- 移行 `0151` から `0158` のうち使う業務と参照先の変更を確認する。操作の統制を記録する場合、権限履歴を無効にしていても `0156` と `0158` の列が必要。車両を削除する際の参照確認には、運行計画・点呼・安全教育の表を加える `0155` が必要。
- Core を直接呼ぶ場合、`RecordInvoice` の引数から `isContractActive` を外す。契約に基づく請求では `ReadInvoiceContract` の結果を `contractProof` に渡す。
- `RecordContract` と `EraseCandidate` で承認の準備を求めると、`approval_payload` を含む結果が返る。この時点では契約の保存や候補者の消去は完了していない。

## v2027.01.01.2 - 2027-01-01

- 商談の集計条件を本人用に版で保存し、部門、担当、段階、月ごとの件数と金額をダッシュボードで再計算できる。備品の棚卸しの残りと、問い合わせの担当候補の照会を追加した（#96、#97、#98）。
- 見積から受注する際に顧客との契約の版を指定できる。購買では一つの支払依頼に分割の期限と金額を定め、完済まで実績を記録できる（#225）。
- 請求書は受注明細の一部の数量を指定できる。免税で登録番号の履歴がない発行者は通常の請求書を作成できる。応答の `issuer.registration_number` はその場合 `null` になる（#92、#222）。
- 基準日ごとの売掛残、入金の承認設定、過払分の返金、取消の仕訳に対応した。仕訳に部門を指定して予算と比べ、管理用の貸借対照表、損益計算書、決算振替案を試算表から確認できる。決算振替の計上には従来の承認を使う（#222）。
- ファイルの分類、付け先全ての閲覧を求める共有設定、範囲を限定したテキスト検索を追加した。添付の受付、掃除、開示での資格の再確認を強化した（#42、#44、#45、#46、#223）。
- 休暇の付与、訂正、繰越、失効、指定日の残高を追加した。消化元を指定した取得実績だけを差し引く。既存の届出は書き換えない（#224）。
- 人事発令の手続きを設定でき、別の従業員の発令が先に確定しても、対象と参照先が同じなら確定できる。入社予定の登録結果、従業員の訂正と名簿のアカウント対応を修正した（#79、#80、#85、#86、#94）。
- 申請の詳細では判断者が証憑名を確認でき、全社一覧は必要なときだけ本文を含められる。現場アプリで失敗の監査を残せないときの応答と、空の保存先の移行前確認を修正した（#84、#87、#88、#89）。
- 通知、管理操作、ロールとアカウントの変更で、処理中の失効や権限の変更を検出する。保存した版を応答に使い、認証時の転送と不正な応答を拒否する。
- 会社の業務を16の目的からたどれるようにし、機能の記載漏れ、重複、使われなくなった依存許可を検査する（#226）。
- 取り込む際は移行 `0145` から `0150` のうち利用する業務の表、索引、トリガーを確認する。追加する表は休暇の付与と個人の商談レポート定義。Core を直接呼ぶ場合、`ReadFileAttachment.execute` に `visibleTypes`、`RecordInvoicePayment.execute` に `accountId`、`procedure`、`submission` を渡す。添付の鍵の版は正の整数の標準表記にそろえる。

## v2027.01.01 - 2027-01-01

- 付け先を覚えていなくても、読める記録に付いたファイルの最新版を題名やファイル名で検索できる。経費の証憑は検索に含めない（#218）。
- 請求書の下書きに請求予定の版と回を指定できる。交付・取消と予定の変更を同時に保存し、予定の変更権限がない場合や競合した場合はどちらも変更しない（#219）。
- 請求書の交付・取消、入金、経費の払い戻しで、同じ要求が予定や仕訳の準備中に重なった場合も、一度だけ保存して同じ結果を返す（#220）。
- 外部の本人情報を複数人分取り込むとき、同じ基準日の従業員と人物をまとめて照合する（#217）。
- 業務の所有者、機能一覧と実装のずれ、ファイルの循環参照、ビューやトリガーを経由する保存先の依存を検査する。会計記録を取り出す範囲と、導入先で行う変換や送信を明記した（#217）。
- 作業依頼のイベントを購読・配信する部品を追加した。全移行を採用する場合は `0144_mcp_events.sql` で購読とイベントの表が加わり、未購読でも対象操作が記録される。配信には導入先での組み込みと設定が必要。

## v2026.12.31.4 - 2026-12-31

- 資格を発行できるかの照会と保存直前の検査で、アカウントの状態と権限の範囲を同じ式で照合する。
- 組織変更の対象ごとに必要な権限を、発令や会社情報の保存処理から独立して検査できるようにした。
- 監査の記録を1行ずつCSVにするときにも、全文の見出し、列順、数式対策と容量の上限を使えるようにした。
- 再送に使う識別子の計算で、既存の値を変えずにUUIDの版とバリアントの設定を共用した。

## v2026.12.31.3 - 2026-12-31

- データベースの失敗を接続断、混雑、上限到達、制約違反などに分ける部品を追加した。例外を監視へ送るとき、元の文面や入力値を使わずに原因の区分を添える。
- 作業依頼の引き継ぎ先と復旧の判定を共用し、成果の承認時には保存した版からも提出者と同じアカウントまたは主体かを照合するようにした。

## v2026.12.31.2 - 2026-12-31

- 勤務先、所属、役職、権限範囲、合議体など20種類の記録について、標準台帳と同じ検査と項目名を単独で使えるようにした。
- 作業依頼の版を読み直す検査と、受諾・提出・承認・差し戻し・引き継ぎ・取消の判定を、保存先や認証方法に依存せず使えるようにした。
- 評価の目標ごとに点数を探し直す処理をなくし、区分ごとの配点と、全体で配点する計算を Core から使えるようにした。既存の評価で受け付ける方針と返す値は変わらない。

## v2026.12.31 - 2026-12-31

更新前に `packages/core/migrations` の 0139 から 0143 を番号順に適用する。新着メールの送信と外部アプリからの照会は、どちらも設定した場合にだけ有効になる。

- 互換性のない変更。全員の工数を読む権限を、`project:read:all` に分けた。`project:read` だけを持つ人は、案件は全件、工数は自分の分だけを読む（`.docs/features/work/client-project.md`）。更新の前に、名前が `project_status_and_effort_readers` で終わるmigrationを当てる。`project:read` を持つロールに `project:read:all` も付けるので、前からの見え方は変わらない。自分の分だけにしたいロールから外す。
  - 工数の一覧（`GET /api/work/projects?kind=effort`、`project_records`）は、だれの分か（`scope`。`own` か `everyone`）を返す。権限の無い人がほかの従業員を指定すると、403の `project_effort_reader_required` で断る。
- 案件の一覧（`GET /api/work/projects?kind=project`、`project_records`）を、状態（`status`。繰り返せる）で絞れるようにした。上のmigrationが索引を足す。
- 案件と工数、取引先（`/api/external/counterparties`、`counterparty_records`）、商品・サービス（`/api/catalog/offerings`、`offering_records`）を、社外の組織と同じく、識別子の並び（`ids`。繰り返せる）で読めるようにした。ほかの記録が指す名前を、台帳を全件読まずに引ける。Coreの台帳の一覧（`CatalogQuery`）も `ids` を受ける。
- 受信箱から個別にメッセージを送り、会話ごとに読み、返信できるようにした。MCP では `messages_send`、`messages_list`、`messages_reply` を使う。新着をメールでも知らせる場合は、送信サービスを接続し、差出人と配信開始日時を指定する。確認済みの宛先に定型文だけを送る。0139 は送信記録の表と未読を探す索引を追加する。
- 勤務の一覧と従業員ごとの月次集計を追加した。他の従業員の勤務を読むには `shift:read` と `shift:read:all` の両方が必要。
- 契約や規程の原本、経費や仕訳の証憑を、対象の記録と版を指定して取り出せるようにした。閲覧資格をその業務で確かめる。申請様式から承認に使う手続きの版も確認できる。
- ロールの有効期間と適用範囲の判定、代理承認ができる期間の確認、順番に承認する人の選択を Core にまとめた。
- 見積と受注で明細の金額計算を共通化した。値引きは数量と単価を掛けた後に 1 行につき 1 回だけ適用し、桁あふれと小計を超える値引きを検出する。
- 受注の取り消しと案件への割り当てや請求書の保存が重なっても、矛盾する記録を残さないようにした。0142 は書き込み時に照合するトリガーを追加する。0140 は顧客ごとに商談を検索する索引を追加する。
- 管理者が許可した外部アプリから、本人とそのアプリに対する本人の権限を確認できるようにした。0143 はアプリの表に `access_json` を追加する。未設定のアプリからは照会できない。
- 受信箱の最終ページでのページ送り、添付ファイル名の扱い、CLI の入力エラーや通信エラーの表示を修正した。複数の通知をまとめて保存し、会社の履歴を照合する際の読み直しも減らした。
- Core から通知メールの表を個別に読み込む場合は `@open-base/core/database/schema/system/notification/email` を使う。
- 分割請求での月末補正と端数の扱い、複数案件で同じ明細を計上する際の残額の計算を追加した。
- 性能計測の項目選択を `@open-base/core/lib/performance-fields` に置き、画面からも監査の実装に依存せず使えるようにした。
- アカウント、本人確認、ロールの更新で、同時変更による中断を同じ基準で識別するようにした。
- 操作の記録と判断に使う、本人、代理実行、自律実行、サービス、未認証の区別を共通化した。
- 手続きの版を保存する際、一意制約や版の競合をほかの障害と区別する処理をまとめた。
- 初期付与と再委任で共用する権限の検査を `coversRolePermissions` とした（未リリースの `coversInitialPermissions` から改名）。
- 添付の送信で書き込みの完了を待ち、同じバッファの一部を送ったときに残りの領域を保持するようにした。
- Worker の障害報告で収集を止める項目を明示し、呼び出し位置を選ぶ処理を共通にした。
- D1、HTTP と画面表示の性能計測で許可した項目だけを取り出せるようにした。
- 日次と週次のバックアップの期限、取得日、対象範囲を点検できるようにした。
- 添付の再利用、原本の照合、複製先の照合を判定する部品を追加した。
- 受注・売上・請求・入金の累計から受注残と未収を求める値を追加した。
- 受信したレポートの転送量、宛先候補、復号後の添付の検査を追加した。
- `CompanyPermissionCheckService` を追加した。権限や承認に期待する条件を、同じ時点の組織と任命で変更前後に照合し、不一致と未確認を区別する。
- 端末とエージェントの報告予定、報告間隔、停止記録から応答期限と稼働状態を判定する `AgentHeartbeatPolicyValue` を追加した。
- Core の `AttachmentPartsValue` で、分割して送る添付の各部分の位置・長さと、再送が必要な番号を求められるようにした。

## v2026.12.28 - 2026-12-28

- 別に配備したアプリの権限の名前を、コードを変えずに登録し、ロールに付けられるようにした。更新の前に、名前が `applications` で終わるmigrationを当てる。新しい表を足すだけで、ほかの表は変わらない。
  - APIは `/api/system/applications`、MCPは `applications_list`、`applications_register`、`applications_update`。登録と変更には `system:admin` と直前の再認証が要る。
  - 権限の名前は `app:<アプリのkey>:<操作>` の形に限る。この製品は意味を解釈しない。
  - 互換性のない変更。`app:` で始まる権限は、登録していなければロールに新しく入れられない（422の `permission_unregistered`）。すでに入っているものは残る。ほかの名前の扱いは変わらない。
  - `/api/system/permission-definitions` の各行に、登録元のアプリ（`application`。この製品の権限は `null`）を足した。
- この基盤を使う人が、不具合、要望、調べごとを報告する機能（`feedback`）を足した。既定では無効で、`ENABLED_OPT_IN_APPS` に `feedback` を足すと使える。更新の前に、名前が `feedback` で終わるmigrationを当てる。新しい表を足すだけで、ほかの表は変わらない。
  - 権限は三つ。`feedback:read` は自分の報告と返信を読み、`feedback:write` は報告して自分の報告に返信する。`feedback:manage` は、全員の報告の閲覧と返信、終了と再開、種類とラベルの変更、消去、ラベルの管理を許す。前の二つと一緒に付ける。
  - APIは `/api/support/feedback` の下、MCPは `feedback_` で始まる9つの道具。URL、メールアドレス、電話、4桁ずつに区切った番号、10桁以上の数字を含む報告と返信は、422の `feedback_private_text_detected` で断る。
- ライセンスをMITと決め、`LICENSE` を置いた。
- Sentryへ送る障害の記録に、送信元のIPアドレスを補わせない指定を付けた。これまでは、この製品がIPアドレスを送らなくても、Sentryが受け取った接続のIPアドレスを利用者として記録していた。
- 経費、請求、入金、仕訳が指す取引先と、商品のプラン、ロールの割り当て、申請の識別子も、Coreの中で小文字に限った。大文字を含むUUIDは入力の誤りとして断る。HTTPとMCPの入力は前から断っているので、変わるのはCoreを直接呼ぶ利用側だけ。
- 商談、見積、購買、契約、署名の記録、備品、案件、会社のプロフィールに項目を足した。どれも省け、送らない利用側の書き込みはこれまで通り動く。これまでの版は書き換えない。更新の前に、名前が `opportunity_cancelled`、`signature_expiry`、`project_opportunity` で終わるmigrationを、番号の順に当てる。索引を一つずつ足すだけで、行は変わらず、前の版もそのまま動く。当てずに更新しても保存はできるが、取り消した商談、期限で絞った署名の記録、商談で絞った案件の一覧が遅くなる。更新した後に保存した版は、前の版に戻すと扱えない。
  - 商談（`/api/commerce/opportunities`、`opportunity_save`）。始まった日（`opened_on`。会社の今日より後は409の `opportunity_opened_in_future`）、説明（`description`）、使っているか取り消したかの状態（`status`）。これまでの版は、日と説明が `null`、状態が `active` で返る。`status` を `cancelled` にすると、間違えて作った商談を、版と指しているものを残したまま取り消せ、`active` で戻せる。取り消した商談は、`status=cancelled` で絞るか識別子で読むときだけ一覧に出て、見込み、営業目標、キャンペーンの集計から外れる。
  - 取り消した商談は、新しく指せない。見積と受注はこれまでの失注した商談と同じ符号で断り、活動は `activity_opportunity_cancelled`、問い合わせは `inquiry_opportunity_cancelled`、署名の記録は `signature_opportunity_cancelled`、案件は `project_opportunity_cancelled`、リードの取引開始は `lead_opportunity_cancelled` で、409を返す。
  - 見積（`/api/commerce/quotations`、`quotation_save`）。見積書に書く日付（`issued_on`。有効期限より後は断る）と、契約の期間の月の数（`term_months`）。書いたものだけが、承認の本文、受注の合意した条件、応答に入る。
  - 購買（`/api/commerce/purchases`、`purchase_save`）。発注書の宛先の人物（`recipient_person_id`）。契約（`/api/commerce/contracts`、`contract_save`）。相手の担当の人物（`counterparty_person_id`）。どちらも、書いた版でだけ、社外の人物の機能と参照の権限（403の `person_reference_forbidden`）と、記録があること（409の `purchase_recipient_unavailable`、`contract_counterparty_person_unavailable`）を確かめる。どれかの版が指す人物は消せない（409の `person_referenced`）。
  - 契約の条件の文（`terms`）は、原本を一つでも結んでいれば、締結した後の版でも `null` にできる。締結した契約の `terms` を必ず文字列として読んでいた利用側は、`null` も受ける。
  - 署名の記録（`/api/commerce/signatures`、`signature_save`）。署名を待つ期限（`expires_on`）。準備と送付の版で決め、送った後は変えない（409の `signature_content_fixed`）。期限を過ぎた日の送付は、409の `signature_sent_after_expiry` で断る。`expires_by` で絞ると、その日までに期限の来る、まだ署名を待つ記録だけが、期限の早い順に並ぶ。
  - 備品（`/api/asset/equipment`、`equipment_save`）。返却期限（`due_on`）が `null` の貸与と、保管場所（`location`）が `null` の備品を記録できる。どちらも必ず文字列として読んでいた利用側は、`null` も受ける。項目そのものは、これまで通り省けない。
  - 案件（`/api/work/projects`、`project_save`）。元になった商談（`opportunity_id`）と、終えた日（`completed_on`）。隣の商品と同じく、省くと `null` になる。商談は、受注の明細を割り当てた案件には書けない（409の `project_opportunity_set_by_order`）。終えた日は完了の版だけに書け、会社の今日より後は409の `project_completed_in_future`。一覧は `opportunity_id` で絞れる。どれかの版が指す商談は消せない（409の `opportunity_referenced`）。
  - 会社のプロフィール（`/api/company/organization-profile` と `/api/company/profile`、`organization_profile_update` と `company_profile_save`）。請求書や見積書の差出人に書く住所（`address`）と電話の番号（`phone`）。`/api/company/organization-profile` の更新では、省けば今の値を残し、`null` で外す。住所か電話を保存した会社のプロフィールは、前の版に戻すと読めない。
  - Coreを直接呼ぶ利用側は、`RecordOpportunity` に会社の今日（`today`）、`RecordActivity` に取り消した商談の識別子（`cancelledOpportunityIds`）、`RecordInquiry` に `isOpportunityCancelled`、`RecordSignature` に `isSubjectCancelled`、`RecordPurchase` に `isRecipientKnown`、`RecordContract` に `isCounterpartyPersonKnown`、`RecordClientProject` に `today`、`isOpportunityKnown`、`isOpportunityCancelled` を渡す。`DeletePerson` の `isReferenced` には `IsPersonReferencedByContracts` と `IsPersonReferencedByPurchases`、`DeleteOpportunity` の `isReferenced` には `IsOpportunityReferencedByProjects` の答えも含める。
- 社外の組織、所属、連絡先、リード、口座、取引先に項目を足した。どれも省け、送らない利用側の書き込みはこれまで通り動く。これまでの版は書き換えず、足した項目は `null` で返る。更新の前に、名前が `organization_kana_and_revenue`、`affiliation_unknown_end`、`contact_fax_refusal`、`lead_kana_and_fax`、`counterparty_code` で終わるmigrationを、番号の順に当てる。所属の表は作り直し、行は全て残る。ほかは索引とtriggerだけが変わり、当てた後も前の版はそのまま動く。当てずに更新すると、終わった日が分からない所属を保存できず、組織とリードの検索が遅くなる。更新した後に保存した版は、前の版に戻すと扱えない。
  - 社外の組織（`/api/external/organizations`、`external_organization_save`）。名称の読み（`name_kana`）、代表者の名前（`representative_name`）、売上高（`annual_revenue_yen`）、決算の月（`fiscal_year_end_month`、1から12）。検索は読みの一部でも当たる。`min_annual_revenue_yen`、`max_annual_revenue_yen`、`fiscal_year_end_month` で絞れる。一度も入れていない仕事と規模の項目は、これまでは応答に現れなかったが、`null` で返る。
  - 社外の所属（`/api/external/affiliations`、`external_affiliation_save`）。終わった日が分からない所属を、`ends_on` を `null` のまま、`ending` に退職（`left`）か不明（`unknown`）を入れて記録できる。`ends_on` が `null` なら続いていると読んでいた利用側は、`ending` も見る。異動（`transferred`）には、これまで通り日が要る。終わった日が分からない所属は、期間の重なりを確かめない。
  - 社外の連絡先（`/api/external/contacts`、`external_contact_save`）。FAXの番号に、FAXを断られた記録（`fax_refusal`）を持てる。電話を断られた記録と同じく、消すか省いた版は409の `contact_fax_refusal_removed` で断り、持つ連絡先は消せない。メールアドレスに、メールが届かなかった日（`undeliverable_on`）を持てる。会社の今日より後は409の `contact_undeliverable_in_future` で断り、アドレスを直した版には引き継がない。
  - リード（`/api/marketing/leads`、`lead_save`）。会社名の読み（`company_name_kana`）、FAXを断られた記録（`fax_refusal`）、メールが届かなかった日（`email_undeliverable_on`）。検索は読みの一部でも当たり、`fax` で番号の完全一致でも探せる。取引開始は、読みを新しい組織に、断られた記録と届かなかった日を連絡先に写す。
  - 取引先の口座（`/api/external/bank-accounts`、`bank_account_save`）。名義の読み（`holder_name_kana`）。検索は読みの一部でも当たる。同じ口座かを見分けるときには比べない。読みのある口座を指す支払依頼は、承認の本文に読みも載せる。読みの無い口座の本文は変わらないので、出してある申請はそのまま使える。
  - 取引先（`/api/external/counterparties`、`counterparty_save`）。会社が付ける番号（`code`）。別の取引先の最新の版が持つ番号は409の `counterparty_code_taken` で断る。利用を止めた取引先も持ち続けるので、使い直すときは `null` で外す。一覧は `code` の完全一致で探せる。番号だけを替えても、見積や購買をやり直さなくてよい。
  - Coreを直接呼ぶ利用側は、`RecordContact` と `RecordLead` に、会社の今日（`today`）を渡す。`RegisterContact` には `fax_refusal` と `undeliverable_on` を渡し、無ければ `null` にする。`AddCampaignMembers` に渡す印は、`refuses_email` の代わりに `cannot_receive_email` にし、`refuses_fax` を足す。`ReadPersonRefusals` と `ReadLeadRefusals` が、この名前で返す。
- 互換性のない変更。キャンペーンの手段に、FAX（`fax`）を足し、郵送（`post`）から分けた。応答の `channel` を読む利用側は `fax` も受ける。郵送として登録したFAXのキャンペーンは、`fax` に直すまで、FAXを断った相手を確かめない。migrationは無い。
  - FAXのキャンペーンの名簿には、FAXを断ったリードと人物を足さず、足した後に断った相手は `is_reachable` が `false` になる。
  - メールのキャンペーンの名簿には、宣伝のメールを断った相手に加えて、メールが届かなかったアドレスしか無い相手も足さない。
- 互換性のない変更。申請を出す、出し直す、取り下げる操作を、Coreの `SubmitApplication`、`ResubmitApplication`、`WithdrawApplication` に移した。migrationは無い。
  - `PUT /api/company/application-requests/:applicationRequest` とMCPの `application_requests_update` を無くした。出した申請は書き換えられないので、必ず断っていた。直すときは、差し戻された後に出し直すか、取り下げて新しく出す。
  - 人事変更と個人データの消去の申請も、判断を待つ間は、申請した人が取り下げられる。これまでは409の `system_template_requires_dedicated_route` で断っていた。取り下げた人事変更の申請は、一覧に `status` が `withdrawn`、`withdrawn_at` が取り下げた日時で載る。
  - 出す、出し直す、取り下げる操作を、監査に残す（`application.submitted`、`application.resubmitted`、`application.withdrawn`）。
  - 申請を受け付ける途中で手続きが公開し直されたら、新しい版で受け付け直す。受け付け直せなければ、500でなく409の `workflow_procedure_changed` で断る。
  - 申請を出す要求の `Idempotency-Key` を見るようにした。同じ人が同じキーで送り直すと、先の申請を返す。これまではキーを見ず、保存の応答が途切れると、申請が二つ出ることがあった。キーは小文字のUUIDにし、違えば400で断る。MCPの `application_requests_submit` は `idempotency_key` で受け取る。
  - 本文がデータベースの一行に入らない申請を、413の `record_too_large` で断る。
  - Coreの `SaveWorkflowCase` は、案件を始めるときに手続きの版が替わっていると `workflow_procedure_changed` を返す。
- 互換性のない変更。申請への判断をCoreの `RecordApplicationDecision` に移し、送り直しと監査をどの申請でもそろえた。migrationは無い。
  - 判断は全て、判断と同じバッチで監査に残る（`action` は `application.decided`、対象は申請の系列）。これまでは、個人データの消去の申請への判断だけが `system.attachment.erasure.decided` で残っていた。その名前の監査は、これから増えない。
  - 同じ人が同じ版と段階に同じ向きの判断を送り直すと、判断を足さずに200で今の状態を返す。これまでは、承認で終わった申請への承認の他は409になった。
  - 承認で終わった申請を、その段階を承認していない人が承認しようとすると、200でなく409の `already_decided` で断る。
  - 合議の最後の反対票で承認に決まったとき、反対した人の要求では、続きの操作（人事変更の発令、個人データの消去）を行わない。承認した人が承認を送り直すか、消去なら実行の操作で進める。これまでは、反対した人が消去の権限を持つと消去まで進み、人事変更では判断が残ったまま403を返した。
  - 代理の判断を保存する直前に委任が取り消されたときは、`already_decided` でなく、`forbidden` か `authority_changed` で断る。
  - Coreの `SaveWorkflowCase` は、委任が切れていると `workflow_delegation_ended` を返す。
- 互換性のない変更。申請の前の版を、提案の履歴の道でなく、申請の詳細で読むようにした。更新の前に、名前が `application_case_subject` と `remove_proposal_history_permissions` で終わるmigrationを当てる。
  - `GET /api/company/application-requests/:applicationRequest` とMCPの `application_requests_show` が、`version` で前の版を返す。読めるのは、その版を出した人、その版で判断した人、`application:read:all` を持つ人だけ。取り下げた申請は、版を指定したときだけ `status` が `withdrawn` で返る。
  - `GET /api/system/proposals/:number/versions/:version`、MCPの `proposal_versions_show`、権限の `system:procedure:read` と `system:procedure:read:all` を無くした。二つの権限だけで前の版を読んでいた人には、`application:read:all` を付ける。migrationは、ロールに付いた二つの権限の行を消す。
  - 申請の案件の対象を、申請の系列と版を指す一つの形にそろえた。migrationは、人事変更と普通の申請の案件の対象だけを、判断を待つものも終わったものも書き直し、要約値、状態、時刻は変えない。
  - migrationを当ててから新しい版を配備するまでに、前の版が受け付けた申請は、前の形の対象になり、新しい版では見つからない。その間は申請を止めるか、配備の後に、名前が `application_case_subject` で終わるmigrationのSQLをもう一度流す。何度流しても結果は同じ。
  - Coreを直接呼ぶ利用側は、`PrepareWorkflowStart` に `seriesId` と `subject` を必ず渡す。`SystemProposals` の `visibleSubjectContexts` は、対象の種類まで指す `visibleSubject` に替わった。
- 互換性のない変更。会社の手続きで申請を出すときと判断するときの確かめを一つにし、申請、人事変更、評価が同じ物を使うようにした。migrationは無い。
  - 休職している人の承認を、人事変更の発令でも数える。これまでは、承認を済ませた後の発令が403になった。休職している評価者から判断を任された人も、評価票を読んで判断できる。
  - 差し戻された申請を、手続きを公開し直した後でも出し直せる。段階と判断者は、手続きの今の版で決め直す。これまでは500になった。
  - 個人データの消去の申請を、申請した人の上長や部署の責任者が判断できる。これまでは403になった。
  - 本人が退職した評価票を、段階に固定した評価者が、判断を待つ間だけ読んで却下できる。承認は409の `applicant_inactive` で断る。
  - 評価の判断待ちの一覧は、資格を読めなかった評価票を黙って外さず、503の `review_inbox_unavailable` で断る。
  - 次の段階の判断者を決められないことを理由に断るのは、今の段階を閉じる承認だけにした。必要な人数が揃う前の承認は残る。
  - 任せた人が自分で判断し終えた段階を代理が判断しようとすると、409の `already_decided` ではなく403の `forbidden` で断る。ほかにも任せている人が居れば、その人の代理として判断できる。
  - 評価の提出と判断のエラーを、申請とそろえた。`approval_authority_unresolvable` は `workflow_unresolvable` に、`decision_not_authorized` は理由に応じて `forbidden`、`already_decided`、`applicant_inactive` になる。次の段階の判断者を決められない承認は、409の `review_decision_conflict` ではなく、422の `workflow_unresolvable` で断る。
  - Coreを直接呼ぶ利用側は、無くした `ResolveCompanyProcedureTask` と `AuthorizeCompanyProcedureDecision` の代わりに、`PrepareProcedureStart` と `PrepareProcedureDecision` を使い、返る文を `SaveWorkflowCase` で保存する。`RevalidateCompanyProcedureAuthority` と `RevalidateCompanyProcedureExecution` は `execute` で呼び、資格を見る相手、部署、外す人を `authoritySubject` にまとめて渡す。
- 互換性のない変更。AIと機械のアカウントを、従業員に結び付いていても、承認者の候補にしない。`POST /api/company/authority-resolutions` の答えにも入れない。migrationは無い。
- 承認の段階に、前の段階で判断した人を外す設定（`exclude_prior_deciders`）を足した。同じ人が二つの段階を通せない承認に使う。APIとMCPの、申請と評価の承認の流れで設定できる。設定しなければ、これまでと変わらない。migrationは無い。
  - 判断した人と、その人に判断を任せた人を外す。残りの人では人数が足りないときは、前の段階を閉じる承認を422の `workflow_unresolvable` で断る。
  - 前の版に戻すと、設定は残るが効かない。
- 互換性のない変更。承認の段階の条件を決められないときは、段階を飛ばさずに、申請と承認を422の `workflow_unresolvable` で断る。これまでは、条件の読む項目が無いか、数の大小を数でない値と、`in` を配列でない値と比べると、条件が成り立たない（`neq` は成り立つ）ものとして進み、要る承認が黙って抜けることがあった。migrationは無い。
  - `all` は成り立たない条件が一つ、`any` は成り立つ条件が一つあれば、決められない条件が残っていても断らない。本文の項目の `exists` と、役職が無いなど値の無い申請者の属性の条件の答えは変わらない。
  - 条件の項目は、配列を添字でたどれる（`goals.0.weight`）。`eq`、`neq`、`in` は、配列や入れ子の値もJSONの形で比べる。
  - 承認の後の操作の無い手続きは、様式の項目を全て埋めても決められない条件があれば、承認の流れも様式も公開できない（422の `workflow_condition_undecidable`）。
  - 更新の前に、公開済みの手続きの条件が読む項目と申請者の属性の名前、比べる値の型を確かめる。省ける項目を読む条件は、`all` で `exists` の条件と並べ直す。条件を決められないまま判断を待っている申請は、承認できない。却下か取り下げの後に、出し直す。
- 互換性のない変更。承認の流れの段階、判断者の選び方、条件に、知らない項目があれば400で断る。これまでは、つづりの違う設定を黙って捨てて公開していた。migrationは無い。
- MCPの `review_cycles_create` で、会社の責任で判断者を決める段階（`governance_authority`）も、APIと同じ書き方で設定できるようにした。
- 承認の候補が100人を超える段階のある申請と、その前の段階を閉じる承認を、500ではなく422の `workflow_unresolvable` で断る。
- 互換性のない変更。Coreの、手続きの承認者を決めるコードを `company/organization` から `company/procedure` に移した。migrationは無い。importしている利用側は、次のように直す。
  - `RevalidateCompanyProcedureAuthority`、`RevalidateCompanyProcedureExecution`、`CompanyProcedureDecisionValue`、`UnresolvableWorkflowStepError` の置き場所の `company/organization` を `company/procedure` に替える。
  - 会社上の資格を誰が持つかは `company/organization` に残り、公開の照会の `ReadOrganizationalAuthorityCandidates` と `ReadCompanyGovernanceAuthority` で読む。
- 互換性のない変更。商談や取引先などの記録に、提案書のようなファイルを付けられるようにした（`.docs/features/knowledge/files.md`、`.docs/decisions/043-open-files-through-the-records-they-are-on.md`。危険度は中、`ENABLED_OPT_IN_APPS` に `file` を足して使う）。一つのファイルを版で持ち、差し替えても前の版を取り出せる。更新の前に、名前が `record_files` で終わるmigrationを当てる。表を足すだけで、これまでの行は変わらず、前の版もそのまま動く。当てないと、ファイルを使わない配備でも、下に挙げる記録を消す操作が失敗する。
  - 付けられるのは、活動、組織、人物、リード、商談、見積、契約、購買、案件、キャンペーン、備品と施設、取引前の確認。一つのファイルをいくつもの記録に付けられ、最後の一つは外せない（409の `file_last_link`）。
  - APIは `GET`・`POST /api/knowledge/files`、`DELETE /api/knowledge/files/:file`、`PUT`・`DELETE /api/knowledge/files/:file/links/:type/:record`、`GET /api/knowledge/files/:file/revisions/:revision/attachments/:attachmentId`。MCPは `file_records`、`file_save`、`file_link`、`file_unlink`、`file_delete`。本体のURLは `record_attachment_url` に `file` を渡して得る。
  - 新しい権限は無い。付いた記録のどれか一つを読める人が、前の版も含めて読め、全てを直せる人が差し替えて消せる。読めない人には404を返す。保存、付け外し、消去、閲覧を監査に残す。
  - ファイルが付いた活動、組織、人物、リード、商談、案件、キャンペーン、備品と施設、取引前の確認は消せない。活動は409の `activity_referenced`、取引前の確認は409の `screening_referenced` を新しく返し、ほかは今ある理由で断る。
  - Coreを直接呼ぶ利用側は、`DeleteActivity` と `DeleteScreening` に `isReferenced` を渡し、ほかの記録を消すユースケースの `isReferenced` にも `IsReferencedByFiles` の答えを含める。
- 互換性のない変更。営業目標の見通しを、会社全体のほか、組織と担当者の目標でも出せるようにし、実績を、受注の台帳でなく、受注の段階にいる商談から数えるようにした（`.docs/decisions/042-count-target-actuals-from-won-opportunities.md`）。APIは `GET /api/commerce/targets/:target/outlook` と `/api/commerce/targets/snapshots`、MCPは `target_outlook`、`target_snapshot_records`、`target_snapshot_save`。
  - 更新の前に、名前が `target_actuals_from_opportunities` で終わるmigrationを当て、続けて配備する。見込みの写しの表を作り直し、前の写しは全て残る。当ててから新しい版を配備するまで、前の版では写しを取れない。
  - 実績は、期日（`close_on`）が期間に入る、受注の段階の商談の金額をそのまま、見込みは、進行中の商談の金額に段階の確度を掛けて数える。これまで見込みに入っていた受注の段階の商談は、実績に移る。受注の合計と商談の金額が違えば、商談の金額を直す。
  - 担当者の目標はその従業員が担当の商談を、組織の目標は、対象の部署と、今日その下にある全ての部署の商談を数える。担当や部署の無い商談は、会社全体の目標にだけ入る。409の `target_outlook_unattributed` は返さなくなった。
  - 応答は、`actual.orders` の代わりに `actual.lines`（`opportunity_id`、`opportunity_revision`、`close_on`、`amount_yen`）と `actual.unpriced_count` を返し、`forecast.ordered_count` と `actual.other_currency_count` を返さない。前の写しの `actual.lines` は、受注の合計を商談ごとにまとめたもので、`opportunity_revision` と `close_on` が `null` になる。合計は変わらず、今の実績との比較にそのまま使える。
  - 見通しと写しに `order:read` と受注の機能は要らなくなった。`target` の前提は `opportunity` だけになる。`opportunity:read` が無いときは、403の `sales_reference_forbidden` でなく `opportunity_reference_forbidden` で断る。見通しを読んでも、受注の閲覧の監査は残らない。写しを `id` で読むときも、数えた商談の行を返すので `opportunity:read` を求める。合計だけの一覧には要らない。
  - Coreの利用側は、`ReadTargetOutlook` と `TakeTargetSnapshot` に、`timeZone` と `canReadSales` の代わりに、今日ある部署とその親（`organizationUnits`）を渡し、商談を読む権限は入口で確かめる。`ReadForecastOpportunities` は担当（`assignee`。絞らなければ `null`）を受け取り、段階の終わりの種類（`outcome`）も返す。`ReadConfirmedOrderTotals` は無くした。
- 会社の休業日の暦を足した（`.docs/features/company/company-calendar.md`。危険度は低、どの配備でも有効）。毎週閉じる曜日と、閉じる日と開ける日を、一年に一つの暦で持ち、期間の営業日を返す。国民の祝日は入っていないので、会社が休む日として入れる。更新の前に、名前が `company_calendars` で終わるmigrationを当てる。
  - APIは `GET`・`POST /api/company/calendars`、`DELETE /api/company/calendars/:calendar`、`GET /api/company/calendars/business-days`（`from` と `to`）。MCPは `company_calendar_records`、`company_calendar_save`、`company_calendar_delete`、`company_calendar_business_days`。
  - 読むのは在籍する人なら誰でもよく、書くのと消すのには `org:manage` が要る。暦の無い年が期間に入る営業日の照会は、404の `calendar_not_found` で断る。Coreの利用側は `ReadBusinessDays` で同じ答えを受け取れる。
- リードの相手と、一度の操作で取引を始められるようにした。社外の組織、人物、所属、連絡先、取引先、商談を作るか使い回し、リードを取引を始めた状態（`converted`）にする。更新した後に保存したリードは、前の版に戻すと扱えない。
  - APIは `POST /api/marketing/leads/:lead/conversion`、MCPは `lead_convert`。会社だけ、人だけのリードでも始められる。商談は、頼んだときだけ作る。
  - 電話を断られた記録と、宣伝のメールの同意と拒否を、連絡先へ写す。同じ番号かアドレスを持つ別のリードの拒否も写す。もうある連絡先には、足りないものだけを足す。
  - 途中で止まっても、同じ要求をもう一度送れば続きから終わる。もうできた商談と違う内容を送ると、409の `lead_opportunity_recorded` で断る。二人が同時に始めても、どの記録も一つになる。取り消した後にもう一度始めると、同じ相手の記録を使い、頼まれた商談を新しく作る。
  - 名称か法人番号が同じ組織があれば、何も作らずに409の `organization_ambiguous` で断り、候補の `organization_ids` を返す。どれかを `organization_id` で選ぶか、どれも別の相手だと確かめたうえで `allow_similar_organization` を真にする。
  - 使うには、リードに加えて `organization`、`person`、`affiliation`、`contact`、`counterparty` の機能（商談も作るなら `opportunity`）を有効にし、それぞれの参照と変更の権限を付ける。足りなければ、何も作る前に403で断る。
  - リードの応答に、取引を始めた日（`converted_on`）が加わる。これまでの版では `null` で返る。一覧は `status=converted` で絞れる。
  - 取引を始めたリードは、キャンペーンの名簿に足さず、進行中のリードにも数えない。
- 互換性のない変更。リードが、確かめた社外の人物（`person_id`）を指せるようにした。更新の前に、名前が `lead_person` で終わるmigrationを当てる。索引を一つ足すだけで、行は変わらない。更新した後に保存したリードは、前の版に戻すと扱えない。
  - `POST /api/marketing/leads` とMCPの `lead_save` は全ての項目を求めるので、`person_id` の無い入力を400で断る。分からなければ `null` にする。新しく指すときは、人物の機能と参照の権限（403の `person_reference_forbidden`）と、記録があること（409の `lead_person_unavailable`）を確かめる。
  - 応答に `person_id` が加わる。これまでの版では `null` で返る。一覧は `person_id` で絞れる。
  - 組織と人物は、リードの最新の版が指しているときだけ消せない。これまでは、前の版だけが指す組織も消せなかった。
  - Coreを直接呼ぶ利用側は、`RecordLead` に `person_id` と `isPersonKnown` を渡す。`IsOrganizationReferencedByLeads` は `IsPartyReferencedByLeads`（`type` と `id`）に替え、その答えを `DeletePerson` の `isReferenced` にも含める。
- 商談が、元になったリード（`lead_id`）と、きっかけになったキャンペーン（`campaign_id`）を指せるようにした。更新の前に、名前が `opportunity_lead_and_campaign` で終わるmigrationを当てる。索引を二つ足すだけで、行は変わらない。更新した後に保存した商談は、前の版に戻すと扱えない。
  - どちらも省ける。省いた版は前の版のものを引き継ぎ、`null` で外す。書いた版でだけ、それぞれの機能と参照の権限（403の `lead_reference_forbidden`、`campaign_reference_forbidden`）と、記録があること（409の `opportunity_lead_unavailable`、`opportunity_campaign_unavailable`）を確かめる。これまでの版の応答には、この二つの項目が現れない。無いものは `null` と同じに読む。
  - `GET /api/commerce/opportunities` とMCPの `opportunity_records` を、`lead_id` と `campaign_id` で絞れる。`campaign_id` は、下に置いたキャンペーンの商談も返し、キャンペーンの参照の権限が要る。
  - `GET /api/marketing/campaigns/summaries` とMCPの `campaign_summary` の応答に、`opportunities` を足した。商談の数と見込みの金額の合計を、進行中、受注、失注に分けて返し、`campaign_id` で絞った商談の一覧と一致する。商談を読めない人と、商談の機能が無効な配備には `null` を返す。
  - 商談の最新の版が指すリードとキャンペーンは消せない（409の `lead_referenced`、`campaign_referenced`）。指し直すか外せば消せる。
  - Coreを直接呼ぶ利用側は、`RecordOpportunity` に `isLeadKnown` と `isCampaignKnown` を渡し、`DeleteLead` と `DeleteCampaign` の `isReferenced` に `IsReferencedByOpportunities` の答えも含める。
- 社外の組織どうしの関係を記録できるようにした。団体の会員（`member_of`）、別の法人の親会社（`parent_of`）、同じ法人の支店（`branch_of`）を、期間とメモを付けて持つ。更新の前に、名前が `organization_relations` で終わるmigrationを当てる。表とtriggerを足し、指されている組織を消させないtriggerを作り直すだけで、これまでの行は変わらず、前の版もそのまま動く。
  - APIは `GET`・`POST /api/external/organizations/relations` と `DELETE /api/external/organizations/relations/:relation`、MCPは `external_organization_relation_records`、`external_organization_relation_save`、`external_organization_relation_delete`。機能と権限は、社外の組織のもの（`organization`、`organization:read`、`organization:write`）を使う。
  - 組織と日を渡すと、その日に続いている関係を、組織がどちらの側にいても返す。返すのは組織の識別子なので、名称は組織の一覧を `ids` で引いて読む。
  - 同じ向きの同じ二つの組織の、同じ種類の関係は、期間を重ねない（409の `organization_relation_overlap`）。親会社も支店の指す先も一つに限らず、たどって元に戻る関係も断らない。
  - 関係のどれかの版が指す組織は消さない（409の `organization_referenced`）。
- 社外の組織を、都道府県か州、業種、従業員数の幅で絞れるようにし、名称と別名の検索が、版の本文を読まないようにした。更新の前に、名前が `organization_search` で終わるmigrationを当てる。索引を一つ足すだけで、行は変わらず、前の版もそのまま動く。この索引が無いと、更新した後の検索は失敗する。
  - APIは `GET /api/external/organizations` の `region`、`industry`、`min_employee_count`、`max_employee_count`、MCPは `external_organization_records` の同じ名前の項目。都道府県か州と業種は、記録した文字列の全体の一致で絞る。
  - 一覧の並びと `next_offset` は変わらない。
- 社外の組織を、取引先でない組織（`without_counterparty`）と、進行中のリードが無い組織（`without_open_lead`）に絞れるようにした。次に声を掛ける相手を選ぶときに使う。migrationは無い。
  - 絞るには、取引先かリードの機能が有効で、その参照の権限が要る（403の `counterparty_reference_forbidden`、`lead_reference_forbidden`）。
  - 対象外のリードしか無い組織は、断られた相手でも出る。声を掛ける前に、組織でリードを引いて断られた記録を確かめる。
- 社外の組織と人物の一覧を、10万件より後も読めるようにした。応答の `next_offset` をそのまま渡して、最後の記録まで読める。
- 届いた請求書を払ってよいかの承認と、その結果を、支払依頼として記録できるようにした（`.docs/features/accounting/payment-requests.md`。機能キー `payment-request`、権限 `payment_request:read`・`payment_request:request`・`payment_request:write`、危険度は高）。使うには、更新の前に名前が `payment_requests` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付け、承認に使う手続きを `PAYMENT_REQUEST_APPROVAL_PROCEDURE` に指定する。用意しているシステム管理者のロールには、migrationが権限を付ける。送金はせず、仕訳も作らない。
  - APIは `GET`・`POST /api/accounting/payment-requests` と、証憑を返す `GET /api/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId`、MCPは `payment_request_records` と `payment_request_save`。`record_attachment_url` は、支払依頼（`payment_request`）の証憑のURLも示す。
  - 相手は名前だけでもよく、取引先、口座、購買は任意で指せる。証憑が一つ以上ある依頼を、出した人と異なる人が承認する。承認した後は内容を変えず、別の承認を受けて取り消す。
  - 取り消しても取り下げてもいない依頼は、同じ購買を二つ以上で指せない。払った事実は、購買の支払の記録か仕訳に残す。
  - 口座の番号は、承認の本文にだけ載せる。支払依頼の一覧、検索、監査、通知には出ない。
  - 支払依頼が指す取引先と口座は、`counterparty_referenced` と `bank_account_referenced` で消さない。Coreの `DeleteCustomer` を直接呼ぶ利用側は、`IsCounterpartyReferencedByPaymentRequests` の答えも `isReferenced` に含める。`DeleteBankAccount` には、`IsBankAccountReferencedByPaymentRequests` の答えを `isReferenced` で渡す。
- 一つの取引の売上を、どの月に、いくら計上するかの予定と、計上した事実を、売上の計上として記録できるようにした（`.docs/features/accounting/revenue-schedules.md`。機能キー `revenue`、権限 `revenue:read`・`revenue:write`、危険度は中）。前提の `counterparty` が無効なら無効になる。使うには、更新の前に名前が `revenue_schedules` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。仕訳と請求書は作らない。
  - APIは `GET`・`POST /api/accounting/revenue-schedules` と `GET /api/accounting/revenue-schedules/totals`、MCPは `revenue_schedule_records`、`revenue_schedule_save`、`revenue_schedule_totals`。
  - 総額を月ごとの行に分ける。月の額の合計は、総額を超えない。計上した月は、予定に戻すまで変えない。計上した売上を減らすときは、後の月に負の額を置く。月の数に上限は無い。
  - 元の受注の明細、案件、契約を一つだけ指せ、同じ元の記録の計上は一つだけになる。受注の明細と、それを引き受けた案件は、どちらか一方だけが売上を持つ。元の記録の無い取引にも作れる。
  - 月ごとの合計を、予定と計上済みに分け、通貨と、税抜か税込かが違う額を足さずに返す。
  - 売上の計上が指す取引先と案件は、`counterparty_referenced` と `client_project_referenced` で消さない。Coreの `DeleteCustomer` と `DeleteClientProject` を直接呼ぶ利用側は、`IsCounterpartyReferencedByRevenueSchedules` と `IsProjectReferencedByRevenueSchedules` の答えも `isReferenced` に含める。
- 一つの取引を、いつ、いくら請求するかの予定と、請求した事実を、請求の予定として記録できるようにした（`.docs/features/accounting/billing-plans.md`。機能キー `billing`、権限 `billing:read`・`billing:write`、危険度は中）。前提の `counterparty` が無効なら無効になる。使うには、更新の前に名前が `billing_plans` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。請求書と仕訳は作らない。
  - APIは `GET`・`POST /api/accounting/billing-plans`、MCPは `billing_plan_records` と `billing_plan_save`。
  - 総額を、請求する日、支払の期日、額を持つ回に分ける。取り消していない回の合計は、総額を超えない。請求した回は、請求前に戻すまで変えない。回の数に上限は無い。
  - 元の受注、案件、契約を一つだけ指せ、同じ元の記録の予定は一つだけになる。元の記録の無い取引にも作れる。
  - 請求の予定が指す取引先と案件は、`counterparty_referenced` と `client_project_referenced` で消さない。Coreの `DeleteCustomer` と `DeleteClientProject` を直接呼ぶ利用側は、`IsCounterpartyReferencedByBillingPlans` と `IsProjectReferencedByBillingPlans` の答えも `isReferenced` に含める。
- 問い合わせの担当者と、カスタマーハラスメントの引き上げ先のロールは、入口が読んだ答えで確かめる。APIとMCPの応答は変わらない。Coreの `RecordInquiry` を直接呼ぶ利用側は、担当者の主体の種類とアカウントが使えるか（`assignee`。担当者がいなければ `null`）を、`RecordInquiryHarassment` を直接呼ぶ利用側は、引き上げ先のロールが引き上げた事案を読めるか（`canRoleReadEscalated`。引き上げない版では `false`）を渡し、どちらも `directory` を渡さない。`InquiryDirectoryAdapter` は無くした。
- 会社の情報を読むたびに、会社の台帳の全ての版を読んでいたのをやめた。会社の情報の版だけを読む。
- 人事の理由を伏せる人が会社の変更の一覧と版の履歴を読むたびに、会社の台帳の全ての版を読んでいたのをやめた。返す版と同じ操作の版だけを読む。答えは変わらない。
- 契約書や注文書などを、だれに送り、だれが、いつ署名したかを、署名の記録として残せるようにした（`.docs/features/commerce/signatures.md`。機能キー `signature`、権限 `signature:read`・`signature:write`、危険度は中）。署名は外の製品か紙で行い、この機能は送信も、結果の受け取りも、証明書の検証もしない。使うには、更新の前に名前が `signatures` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。
  - APIは `GET`・`POST /api/commerce/signatures` と、書類を返す `GET /api/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId`、MCPは `signature_records` と `signature_save`。書類を開くURLは `record_attachment_url` が示す。
  - 準備（`prepared`）、送付（`sent`）、締結（`completed`）か取り消し（`cancelled`）の順に記録する。紙などで済んだ署名は、最初の版を締結にする。送った後は宛先と原本を変えられず、締結の後は返ってきた書類を足すだけになる。順番が入れ替わって届いた結果と、二度届いた結果は、理由ごとの409で断る。
  - 外の製品が書類に付けた ID は、一つの記録だけが持つ（409の `signature_external_document_taken`）。
  - 取引を進める前に確かめる利用側は、Coreの `IsSignatureCompleted` に見積か契約の識別子と版を渡すと、その版への署名が済んでいるかを真偽だけで受け取れる。このリポジトリの入口は、どの取引にも署名を求めない。
  - 署名の記録が指す商談と連絡先は、`opportunity_referenced`、`contact_referenced` で消さない。Coreの `DeleteOpportunity` と `DeleteContact` を直接呼ぶ利用側は、`IsOpportunityReferencedBySignatures` と `IsContactReferencedBySignatures` の答えも `isReferenced` に含める。
- 互換性のない変更。商品・サービスのコード（`code`）を省けるようにし、説明（`description`）を足した（`.docs/features/catalog/offerings.md`）。APIは `/api/catalog/offerings`、MCPは `offering_save` と `offering_records`。一覧は、省いた項目を返さない。コードを必ず読む利用側は、無い場合も受ける。Coreの `RecordOffering` を直接呼ぶ利用側は、変えなくてよい。
- リモートMCP（`/mcp`、`/connector`）は、設定で止めた機能の道具を一覧に出さない（`.docs/decisions/040-same-tools-for-everyone.md`）。これまでは出したままで、呼ぶと404だけを返していた。止めた機能の道具を直に呼ぶと、無い道具として断る。一覧はこれまでどおり、どのAccountにも同じで、ロールや権限では変わらない。使う権限が無いときは、呼んだときに断る。手元で動かす入口（標準入出力）は、全ての道具を出す。
- どの一覧も、最後の記録まで読めるようにした。`offset` を、監査、通知、定期処理の記録、従業員の名簿は1万まで、ほかの一覧は10万までにしていて、それより後の記録を読めなかった。応答の形と並びは変わらない。
- 互換性のない変更。契約に、締結前の版（状態 `draft`、変更の種類 `drafted`）と担当の従業員（`owner_employee_id`）を足した（`.docs/features/commerce/contracts.md`）。APIは `/api/commerce/contracts`、MCPは `contract_save` と `contract_records`。
  - 更新の前に、名前が `contract_drafts_and_owner` で終わるmigrationを当て、続けて配備する。契約の表を作り直し、これまでの版は、担当の無いものとして全て残る。当ててから新しい版を配備するまで、前の版では契約の書き込みが失敗する。一覧と、契約を指す購買、請求、ソフトウェアの契約はそのまま動く。
  - 契約を書くときは、担当を必ず送る。いなければ `null` にする。省くと400で断る。決めるときと替えるときだけ、今日在籍する従業員かを確かめ、違えば409の `contract_owner_unavailable` で断る。担当だけを替えるときは訂正の版にする。
  - 担当の在籍と取引先の役割を確かめる今日の日付は、会社の時間帯（`COMPANY_TIME_ZONE`）で決める。取引先の役割はUTCの日付で確かめていたので、日本では、昨日で終わった役割を朝9時まで使えた。
  - 締結した後に届いた原本だけを、訂正の版で足せる。これまでは、ほかの項目も直さないと409の `invalid_contract_transition` で断っていた。
  - 締結日（`concluded_on`）と条件の文（`terms`）は、締結前の版と、締結しないまま取り消した版で `null` になる。条件の文を省けるのは、原本が一つ以上あるときだけ。締結の版には、どちらも要る。契約を読む利用側は、`draft` の状態と、この二つの `null` を受ける。
  - 購買、請求、ソフトウェアの契約は、締結前の契約を断る。締結した後も、締結前の版の番号は断るので、締結した版の番号を指す。
  - 一覧は、`status`、`owner_employee_id`、`due_from` でも絞れる。`due_from` と `due_by` を渡すと、期限を過ぎた契約を除いて、判断が近い契約だけを返す。`due_by` は、履歴（`history`）とも一緒に使える。
  - Coreの `RecordContract` を直接呼ぶ利用側は、`owner_employee_id` と、担当の従業員が在籍しているか（`isOwnerActive`）を渡す。担当がいなければ `false` でよい。
- 互換性のない変更。契約と規程の原本、経費と仕訳の証憑を、記録に結んだ後も、その記録を読める人が取り出せるようにした（`.docs/decisions/039-return-linked-files-through-their-record.md`）。これまでは、結んだ時から、預けた本人も取り出せなかった。
  - APIはどれも `GET` で、`/api/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId`、`/api/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId`、`/api/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId`、`/api/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId`。`Range` の一つの範囲も返す。指定した版が指す添付だけを返し、無い記録、読めない記録、版が指さない添付は、同じ404（`attachment_not_found`）で断る。取り出しは、記録と版を対象に監査に残り、残せなければ返さない。
  - MCPは `record_attachment_url` が、サインインしたブラウザで開くURLを示す。本体は会話に載せない。
  - 経費を承認する人は、全員の経費を見る権限が無くても、自分が判断する申請が指す版の証憑を開ける。証憑のURLに `application_number` で申請の番号を付ける。承認する人のロールに `expense:read` を付ける。
  - 経費の申請の本文（`expense_terms`）は、証憑の件数（`evidence_count`）の代わりに、添付の識別子（`evidence`）を持つ。更新の前に出した申請の本文とは合わなくなるので、承認待ちの申請と、承認されたがまだ経費に記録していない申請は、出し直す。
  - `regulation:acknowledge` だけを持つ人も、確認を記録できる版の原本を開ける。`journal:read` を持つ人は、経費から作った仕訳の証憑として、経費の領収書を開ける。
- 作業の証拠（`GET /api/work/tasks/:task/evidence/:attachment`）は、結んだ後に検査し直して断られたファイルを返さず、503で断る。取り出しの監査は、操作した資格（`authorization`）を作業のほかの操作と同じ形で残し、要求の番号（`request_id`）も持つ。
- 互換性のない変更。備品と施設の点検に、確かめた日、結果、メモ（`inspection`）を残し、現物が無かった物を一覧で絞れるようにした（`.docs/features/asset/assets.md`）。APIは `/api/asset/equipment`、MCPは `equipment_save` と `equipment_records`。
  - 点検（`action` が `inspect`）を書くときは、`inspection` に、確かめた日（`on`）、結果（`result`。`present`、`damaged`、`missing` のどれか）、メモ（`note`。無ければ `null`）を必ず送る。省くか、ほかの操作に付けると400、会社の今日（`COMPANY_TIME_ZONE`）より後の日は409の `asset_inspected_in_future` で断る。
  - 一覧は、最後の点検の結果を `inspection` で返し、`inspection_result` で絞れる。絞った一覧に、廃棄した物は入らない。これまでの点検は `inspection` を `null` で返し、記録した時刻（`inspected_at`）は変わらない。
  - 貸し出しの返却期限も、UTCでなく会社の今日と比べる。日本では朝9時まで、前の日を期限にして貸せていた。
  - 更新の前に、名前が `equipment_inspection_result` で終わるmigrationを当てる。足すのは索引だけ。
  - Coreの `RecordAsset` を直接呼ぶ利用側は、会社の今日（`today`）と、点検のときの `inspection` を渡す。
- 互換性のない変更。案件を作業の区切り（`work_items`）に分け、工数を区切りに付けられる（`work_item_id`）ようにした（`.docs/features/work/client-project.md`）。APIは `/api/work/projects`、MCPは `project_save` と `project_records`。
  - 区切りは、識別子、名前、`open` か `closed` の状態を持つ。案件の一覧は、区切りごとの実績（`actual_minutes`）も返す。数に上限は無い。
  - 案件を書くときは `work_items` を、工数を書くときは `work_item_id` を必ず送る。無ければ空の並びと `null` にする。省くと400で断る。これまでの案件と工数は、全ての版がこの値で読める。
  - 工数を新しく付けられるのは、その案件の開いている区切りだけで、違えば409の `project_work_item_unavailable` で断る。工数の最新の版が指す区切りは案件から外せず（409の `project_work_item_referenced`）、閉じる。
  - Coreの `RecordClientProject` を直接呼ぶ利用側は、案件に `work_items`、工数に `work_item_id` を渡す。
- 案件に新しく指す顧客と商品が使えるかを、UTCでなく会社の今日（`COMPANY_TIME_ZONE`）で確かめる。日本では、その日から使える顧客と商品を、朝9時まで指せなかった。
- 案件の一覧を、後ろのページでも速く読めるようにした。飛ばした案件の工数まで足していたので、後ろほど遅かった。工数は、記録した従業員（`employee_id`）と作業日の範囲（`from`、`to`。両端の日を含む）でも絞れる（`GET /api/work/projects?kind=effort`、MCPの `project_records`）。更新の前に、名前が `project_search_indexes` で終わるmigrationを当てる。足すのは索引だけで、応答の形と並びは変わらない。
- 閲覧を途中で断った添付の本体を、開いたままにしない。
- 作業依頼の版がデータベースの一行に入らないときは、503でなく413で断る。
- 互換性のない変更。商談の取引先が今日有効な顧客かを確かめる日付を、UTCでなく会社の時間帯（`COMPANY_TIME_ZONE`）で決めるようにした。設定の無い配備では、取引先のある商談の書き込みを、503の `company_time_zone_unavailable` で断る。
- 互換性のない変更。見積、受注、購買で期限や期間を確かめる今日の日付を、UTCでなく会社の時間帯（`COMPANY_TIME_ZONE`）で決めるようにした。これまで日本では、期限の翌日も朝9時まで受注でき、期間で切り替わる契約や商品も朝9時まで切り替わらなかった。設定の無い配備では、見積と購買の書き込みと、受注の確定を、503の `company_time_zone_unavailable` で断る。
- 仕入先との契約で決めた額の中の発注を、承認を受けずにできるようにした。できるのは、`PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT` を `true` にした配備だけで、設定が無ければ、これまでどおり全ての発注に承認を求める。migrationは無い。
  - 対象は、仕入先との有効な契約を指し、総額がその契約で決めた額（`fixed` は契約の額、`recurring` は一回の額）を同じ通貨で超えない依頼。発注の `application_number` を `null` にする。契約を指さない依頼、額を決めていないか単価だけを決めた契約を指す依頼、額を超える依頼は、409の `purchase_approval_required` で断る。
  - 承認を省いた発注は、`approval` の `application_number` が `null` になり、根拠の `contract` を後の版でも持つ。発注した後の変更は、依頼の総額を超えられない。承認を受けた発注の形は変わらない。
  - 同じ契約で何度発注したかは数えない。契約を登録できる人が、承認の要らない相手と一件の額を決めることになる。設定する前に、`contract:write` を持つ人を確かめる。設定の値が `true` と `false` のどちらでもなければ、購買の書き込みを503の `purchase_approval_waiver_setting_invalid` で断る。
  - Coreの `RecordPurchase` を直接呼ぶ利用側は、`isApprovalWaivedUnderContract` を渡す。承認を省かないなら `false`、省くなら `IsWithinSupplierContract` の答えにする。
  - 承認を省いた発注は、前の版に戻すと扱えない。
- 承認を受けずに受注できるようにした。できるのは、`ORDER_APPROVAL_WAIVED_AT_LIST_PRICE` を `true` にした配備だけで、設定が無ければ、これまでどおり全ての受注に承認を求める。migrationは無い。
  - 対象は、どの明細にも値引きが無く、どの明細の提示単価も値引きの前の単価（`list_unit_minor`）以上の見積。申請番号（`application_number`）を `null` にして受注する。安くした明細か、値引きの前の単価の無い明細がある見積は、409の `order_approval_required` で断る。
  - 承認を省いた受注は、`application_number` が `null` になる。受注のほかの項目は変わらない。
  - 標準価格でも、どの価格表の価格でもよいので、商品と価格表を直せる人が、承認の要らない単価を決めることになる。設定する前に、`offering:write` を持つ人と、特別に安い価格表が使用中でないかを確かめる。設定の値が `true` と `false` のどちらでもなければ、受注の書き込みを503の `order_approval_waiver_setting_invalid` で断る。
  - Coreの `RecordOrder` を直接呼ぶ利用側は、`isApprovalWaivedAtListPrice` を渡す。承認を省かないなら `false` にする。
  - 承認を省いた受注は、前の版に戻すと扱えない。
- 請求書と返還の請求書に、会社が付ける番号（`number`）を残せるようにした。更新の前に、名前が `invoice_numbers` で終わるmigrationを当てる。索引とtriggerを一つずつ足し、交付した内容を固定するtriggerを作り直すだけで、行は変わらず、前の版もそのまま動く。
  - 決まりは見積の番号と同じ。省けて、自動では付かない。訂正で後から付けてもよく、付けた後は変えられない（409の `invalid_invoice_transition`）。請求書と返還の請求書を通して重なる番号は、409の `invoice_number_taken` で断る。交付の順に振る連番（`issue.number`）は、これまでどおり別に振る。
  - `GET /api/accounting/invoices` とMCPの `invoice_records` を、番号の完全な一致で絞れる。
  - 番号を付けた請求書は、交付と取消の申請の本文（`invoice_terms`）に番号が載る。番号の無い請求書の本文は変わらないので、承認を待つ申請はそのまま使える。番号を付けた請求書は、前の版に戻すと扱えない。
- 見積に、会社が付ける番号（`number`）を残せるようにした。更新の前に、名前が `quotation_numbers` で終わるmigrationを当てる。索引とtriggerを一つずつ足すだけで、行は変わらず、前の版もそのまま動く。
  - 番号は省けて、自動では付かない。後の版で付けてもよく、付けた後は変えられない（409の `invalid_quotation_transition`）。ほかの見積と重なる番号は、409の `quotation_number_taken` で断る。
  - `GET /api/commerce/quotations` とMCPの `quotation_records` を、番号の完全な一致で絞れる。
  - 番号は、承認に回す条件と、受注の合意した条件に入る。番号の無い見積の本文は変わらない。番号を付けた見積と受注は、前の版に戻すと扱えない。
- 地域や販路で価格を分けられるように、価格表を足した（`.docs/decisions/037-price-lists-hold-only-a-name.md`）。更新の前に、名前が `price_lists` で終わるmigrationを当てる。表とtriggerを足すだけで、これまでの行は変わらず、前の版もそのまま動く。
  - 価格表は、名前と使用中かどうかだけを持つ。APIは `GET`・`POST /api/catalog/price-lists` と `DELETE /api/catalog/price-lists/:priceList`、MCPは `price_list_records`、`price_list_save`、`price_list_delete`。機能と権限は、商品・サービスのもの（`offering`、`offering:read`、`offering:write`）を使う。
  - 商品のプランの価格に、省ける `price_list_id` を足した。省いた価格は、これまでどおり標準価格になる。期間の重なりは、通貨と価格表が同じ価格どうしで確かめる。記録の無い価格表は、409の `offering_price_list_unavailable` で断る。
  - 商品か見積のどれかの版が指す価格表は消さない（409の `price_list_referenced`）。
- 見積に、省ける項目を五つ足した。宛先の人物（`recipient_person_id`）、使った価格表（`price_list_id`）、値引きの理由（`discount_reason`）、明細のプラン（`plan_id`）と値引きの前の単価（`list_unit_minor`）。書いたものだけが、承認に回す条件と、受注の合意した条件に入る。書かない見積の本文は変わらないので、承認を待つ見積も、承認を受けた見積も、そのまま受注できる。
  - 値引きの前の単価が、明細の指す商品の版で今日有効な価格と違えば409の `quotation_list_price_mismatch`、使わなくなった価格表なら409の `quotation_price_list_unavailable` で断る。
  - 宛先のある見積を下書きするか提出するには、機能 `person` と権限 `person:read` が要る（403の `person_reference_forbidden`）。記録の無い人物は、409の `quotation_recipient_unavailable` で断る。見積のどれかの版の宛先になった人物は消せない（409の `person_referenced`）。
  - Coreを直接呼ぶ利用側は、`RecordOffering` に `priceListRepository`、`RecordQuotation` に `isPriceListActive`、`areListPricesCorrect`、`isRecipientKnown` を渡す。見積を使う利用側は、`DeletePerson` の `isReferenced` に `IsPersonReferencedByQuotations` の答えも含める。
  - 足した項目を書いた商品、見積、受注は、前の版に戻すと扱えない。
- 見積を提出した後に商品の価格や取引先の名称を直しても、見積を出し直さずに受注できるようにした。受注を確定するときに確かめるのは、見積が期限内の最新の版であること、取引先が有効な顧客であること、商談が失注していないこと、商品を今日も提供していることの四つになる。これまでは、商品を少しでも直すか、取引先の担当と理由のほかを直すと、409の `order_quotation_outdated` になった。見積を保存するときに、商品と取引先の最新の版を写しているかを確かめるのは変わらない。
- 見積の一覧を商談で絞れるようにした。APIは `GET /api/commerce/quotations` の `opportunity_id`、MCPは `quotation_records` の `opportunity_id`。更新の前に、名前が `quotation_opportunity` で終わるmigrationを当てる。索引を一つ足すだけで、行は変わらず、前の版もそのまま動く。
- 取引を始める前に相手を確かめたことを、取引前の確認として記録できるようにした（機能キー `screening`、権限 `screening:read`・`screening:request`・`screening:write`、危険度は中）。相手は社外の組織か人物で、取引先に登録する前でも確かめられる。使うには、更新の前に名前が `screenings` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。外部の名簿への照会はせず、取引してよいかも決めない。
  - APIは `GET`・`POST /api/external/screenings` と `DELETE /api/external/screenings/:screening`、MCPは `screening_records`、`screening_save`、`screening_delete`。
  - 依頼の権限だけの人は、確認を頼めるが結果を読めない。組織、人物、取引先を読める人にも、結果と、確認があることを返さない。
  - 結果を一度でも付けた記録は、取り消した後も消さない。結果の付いていない依頼は消せる。
  - 取引を進める前に確かめる利用側は、Coreの `IsPartyCleared` に相手の種類、識別子、日を渡すと、その日に確認が済んでいるかを真偽だけで受け取れる。このリポジトリの入口は、どの取引にも確認を求めない。
  - 確認のある組織と人物は `organization_referenced`、`person_referenced` で消さない。Coreの `DeleteOrganization` と `DeletePerson` を直接呼ぶ利用側は、`IsPartyReferencedByScreenings` の答えも `isReferenced` に含める。
- 取引先に掛けで売ってよい額を、与信の限度額として記録できるようにした（機能キー `credit-limit`、権限 `credit_limit:read`・`credit_limit:request`・`credit_limit:write`、危険度は中）。前提の `counterparty` が無効なら無効になる。使うには、更新の前に名前が `credit_limits` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付け、承認に使う手続きを `CREDIT_LIMIT_APPROVAL_PROCEDURE` に指定する。用意しているシステム管理者のロールには、migrationが権限を付ける。信用調査はしない。
  - APIは `GET`・`POST /api/external/credit-limits` と `GET /api/external/credit-limits/effective`、MCPは `credit_limit_records`、`credit_limit_save`、`credit_limit_effective`。
  - 一つの記録が一回の決定になる。申請した人と異なる人が承認した申請だけを限度額として記録し、取引先と日を渡すと、その日に効いている額を通貨ごとに返す。売掛と受注の残りは引かない。
  - 承認の申請の書式には、文字の `credit_limit_id`、`credit_limit_terms`、`currency` と、数の `credit_limit_revision`、`limit_minor` を必須の項目として置く。
  - 申請の権限だけの人は、自分の申請だけを読める。取引先を読める人にも、限度額と、限度額があることを返さない。
  - 限度額か申請のある取引先は `counterparty_referenced` で消さない。Coreの `DeleteCustomer` を直接呼ぶ利用側は、`IsCounterpartyReferencedByCreditLimits` の答えも `isReferenced` に含める。
  - 前に決めた、承認の記録の無い限度額を移す利用側は、Coreの `RecordCreditLimit` に `waivesApproval` を渡す。APIとMCPでは受けない。
- 取引先に払うときの振込先を、取引先の口座として記録できるようにした（機能キー `bank-account`、権限 `bank_account:read` と `bank_account:write`、危険度は中）。前提の `counterparty` が無効なら無効になる。使うには、更新の前に名前が `bank_accounts` で終わるmigrationを当て、機能を有効にし、使う人のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。送金はしない。
  - APIは `GET`・`POST /api/external/bank-accounts` と `DELETE /api/external/bank-accounts/:bankAccount`、MCPは `bank_account_records`、`bank_account_save`、`bank_account_delete`。
  - 権限は取引先と別で、取引先を読める人にも、口座の中身と、口座があることを返さない。登録、訂正、削除にも参照の権限が要る。番号と名義は監査に残さない。
  - 登録と訂正には理由が必ず要り、前の番号は履歴に残る。番号は先頭の0を残し、国内の銀行は4桁、支店は3桁に限る。国外の口座は、BICかその国の銀行の番号と、IBANか口座番号で受ける。同じ取引先の同じ使用中の口座は、409の `bank_account_duplicate` で断る。
  - 口座のある取引先は `counterparty_referenced` で消さない。Coreの `DeleteCustomer` を直接呼ぶ利用側は、`IsCounterpartyReferencedByBankAccounts` の答えも `isReferenced` に含める。
- 作業依頼の内容、受入条件、成果に、CRが重なった改行（`\r\r\n`）が入っていると、出した成果の要約値が合わず、承認できなくなる誤りを直した。重なったCRも一つの改行にそろえる。
- チームと同じ識別子の部署を台帳に書く変更を、422の `unit_id_in_use` で断る。これまでは、チームの名前と置き場所が部署の値に書き換わっていた。
- 互換性のない変更。問い合わせの版が、そこから生まれたリード（`lead_id`）と商談（`opportunity_id`）を指せるようにした。新しい版を配備する前に、名前が `inquiry_lead_and_opportunity` で終わるmigrationを当てる。行は変わらない。
  - 省いた版は前の版のものを引き継ぎ、`null` で外す。書いた版でだけ、それぞれの機能と参照の権限（`lead_reference_forbidden`、`opportunity_reference_forbidden`）と、記録があること（`lead_not_found`、`opportunity_not_found`）を確かめる。
  - 問い合わせの一覧を `lead_id` と `opportunity_id` で絞れる。これまでの版の応答には、この二つの項目が現れない。無いものは `null` と同じに読む。
  - 問い合わせの最新の版が指すリードと商談は消せない（`lead_referenced`、`opportunity_referenced`）。指し直すか外せば消せて、前の版には識別子だけが残る。内容を消去した問い合わせは妨げない。
  - 終えた後に商談が生まれることがあるので、終了した問い合わせにも終了のまま版を足せる。保存期間による消去は、終了した日ではなく、最後の版の日から数える。
  - Coreを直接呼ぶ利用側は、`RecordInquiry` に `isKnownLead` と `isKnownOpportunity` を渡し、`DeleteLead` と `DeleteOpportunity` の `isReferenced` に `IsReferencedByInquiries` の答えも含める。
- 互換性のない変更。問い合わせの受付を広げた（`/api/support/inquiries`、MCPの `support_inquiry_save` と `support_inquiry_records`）。新しい版を配備する前に、名前が `inquiry_intake` で終わるmigrationを当てる。問い合わせと経過の表を作り直すが、行、版、消去の記録は変わらない。
  - 内容（`body`）は空の文字列でよい。資料の請求のように、内容の無い問い合わせを受け付けられる。版の理由（`reason`）は省ける。省いた版の応答には、項目が現れない。
  - 台帳にいない相手の会社名（`organization_name`）、役職（`title`）、メールアドレス（`email`）、電話（`phone`）を、名前と住所と分けて持つ。名前、会社名、メールアドレス、電話のどれか一つが要り、名前は `null` のことがある。名乗らなかった項目は省けるので、これまでの送り方も受け付ける。
  - これまでの版の応答には、分けた項目が現れない。無いものは `null` と同じに読む。消去は、分けた項目も空にする。
  - 電話には、個人番号に見える並びの確かめをしない。国番号の付いた番号の検査用数字が、偶然に合うことがある。
  - 件名は200字から1000字までになり、内容と経過の本文の20,000字、名前の200字、住所の500字の上限をなくした。
  - 一覧の並びは、記録のIDの順から、受け付けた日時の順になる。終了していない状態で絞ると古い順、ほかは新しい順。経過は記録した順に返す。
  - 検索語は、件名に加えて、台帳にいない相手の名前、会社名、メールアドレス、電話にも一致する。電話は記号の違いを無視する。
  - 人物、組織、取引先で絞る一覧と、それを消す前の確かめは、問い合わせの全件を読まずに索引で引く。
  - 前の版のWorkerに戻すと、新しい版で保存した問い合わせに版を足せない。Coreの `RecordInquiry` を直接呼ぶ利用側は、分けた項目の無いところに `null` を渡す。
- 社外の組織、人物、リードの一覧を速くした。件数によらず、頁の大きさだけ読む。並びと中身は変わらない。
- Coreの台帳の保存と削除が返す断り（`catalog_write_conflict`、`catalog_record_referenced`、`reference_unavailable` など）の `cause` に、もとのデータベースの誤りを残すようにした。破られた制約やtriggerの名前が分かる。APIの応答には出ない。
- 互換性のない変更。添付の本体を溜めずに流して預かり、流して返す（`.docs/decisions/036-seal-attachments-in-chunks-and-stream-them.md`）。1つ25MBの上限を外し、要求の本文の上限（1,000,000バイト）も添付を預ける道には掛けない。預けられる大きさは、配備先が受け付ける要求の本体の大きさ（契約で決まる）までになる。
  - 更新の前に、名前が `attachment_chunks` で終わるmigrationを当てる。行、索引、trigger、外部キーは変わらず、これまでの添付は移し替えずに読める。前の版は、migrationの後の表でもそのまま動くが、新しい版が預かった添付は読めない。
  - 預ける要求は、form-dataをやめ、`POST /api/system/attachments?file_name=<名前>` にファイルをそのまま本体として送る。種類は `Content-Type`、大きさは `Content-Length` で受け取り、大きさが無ければ411（`attachment_length_required`）、届いた量が違えば400（`attachment_byte_size_mismatch`）で断る。`attachment_file_required` と `attachment_byte_size_exceeded` は無くなった。ファイル名がURLに入るので、クエリ文字列を配備先の実行ログに残さない設定（`redact_query_string`）を確かめる。
  - 本体を返す二つの道（`GET /api/system/attachments/:attachment` と `GET /api/work/tasks/:task/evidence/:attachment`）は、`Range` の一つの範囲を206で返す。本体に重ならない範囲は416（`attachment_range_not_satisfiable`）で断る。閲覧の監査に、返した範囲（`range`）が残る。
  - 返している途中で本体が壊れていると分かったら、応答を途中で切り、実行ログに `system_attachment_response_failed` を残す。受け取る側は、状態の番号だけでなく、本体を最後まで読めたかを確かめる。
  - 本体を書き終えていない添付は、預けた本人にも返さない（404の `attachment_not_pending`）。
  - MCPの `foundation_request` は、添付の本体を文字にして返すのをやめ、読まずに断る。本体はAPIから直接受け取る。
  - Coreを直接呼ぶ利用側は、`StoreAttachment` に `contents`（`AttachmentContentAdapter`）を渡し、`content` をバイトの流れ、`byteSize` を申告された大きさにする。`ReadUnlinkedAttachment` は `range` を受け、`content` を流れで返す。検査器（`AttachmentContentScanner`）の `content` も流れになる。`AttachmentKekValue` は鍵だけを扱い、`encrypt` と `decrypt` は `issue` と `unwrap` に替わった。
- 添付を別の置き場へ写す道具（`ops:attachments:replicate`）が、本体を溜めずに流す。5MiBを超える本体は部品に分けて書くので、写す先の資格に、書きかけの部品を捨てる操作（`AbortMultipartUpload`）も許す。
- 多くの相手にまとめて声を掛ける企画と、声を掛ける相手の名簿を、キャンペーンとして記録できるようにした（機能キー `campaign`、権限 `campaign:read` と `campaign:write`、危険度は低）。使うには、更新の前に表を足すmigration（`campaigns`、`campaign_members`）を当て、機能を有効にし、使う人のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。
  - APIは `GET`・`POST /api/marketing/campaigns` と `DELETE /api/marketing/campaigns/:campaign`、MCPは `campaign_records`、`campaign_save`、`campaign_delete`。
  - ほかのキャンペーンを親にして何段でも束ねられる。親をたどると自分に戻る付け替えは、409の `campaign_cycle` で断る。
  - 名簿には、リードと社外の人物を、識別子を並べるか、リードの一覧と同じ条件を渡して、まとめて足せる。送り直しても増えない。対象外のリードと利用停止にした人物は足さず、手段が電話なら電話を断った相手、メールなら宣伝のメールを断った相手を足さない。断った相手を同じ番号かアドレスで登録し直しても足さない。後から断られた相手は、一覧の `is_reachable` が `false` になる。
  - 名簿のAPIは `GET`・`POST /api/marketing/campaigns/members`、`POST /api/marketing/campaigns/members/additions`、`DELETE /api/marketing/campaigns/:campaign/members/:type/:record`、人数は `GET /api/marketing/campaigns/summaries`。MCPは `campaign_member_records`、`campaign_member_add`、`campaign_member_save`、`campaign_member_delete`、`campaign_summary`。
  - 名簿に居るリードは `lead_referenced`、人物は `person_referenced` で消さない。Coreの `DeleteLead` と `DeletePerson` を直接呼ぶ利用側は、`IsCampaignMember` の答えを `isReferenced` に含める。
- 活動が、リード（`lead`）とキャンペーン（`campaign`）も指せるようにした。まだ社外の人物にも組織にも登録していない相手への電話を残せる。指すには、それぞれの参照の権限が要る。活動が指すリードは `lead_referenced`、キャンペーンは `campaign_referenced` で消さない。Coreの `DeleteLead` と `DeleteCampaign` を直接呼ぶ利用側は、`IsReferencedByActivities` の答えも `isReferenced` に含める。
- リード、社外の人物、社外の組織の一覧を、識別子を並べて読めるようにした（`GET /api/marketing/leads`、`/api/external/people`、`/api/external/organizations` の繰り返しの `ids`、MCPの `lead_records`、`external_person_records`、`external_organization_records` の `ids`）。名簿や活動が指す相手の名前を、一度に読める。
- 活動の件数を読めるようにした。指す記録ごとの最後に済んだ日、次の予定の日、種類と状態と電話の結果ごとの件数は `GET /api/commerce/activities/summaries` とMCPの `activity_summary`、期間の担当ごとの件数は `GET /api/commerce/activities/counts` とMCPの `activity_counts`。
- 互換性のない変更。商談に、担当の従業員（`owner_employee_id`）、担当の部署（`organization_unit_id`）、関わる社外の人物（`stakeholders`）を足した（`.docs/features/commerce/sales-pipeline.md`）。APIは `/api/commerce/opportunities`、MCPは `opportunity_save` と `opportunity_records`。更新の前に、名前が `opportunity_owner_and_stakeholders` で終わるmigrationを、段階のmigrationに続けて当てる。
  - 商談を書くときは、この三つを必ず送る。無ければ `null`、`null`、空の並びにする。省くと400で断る。これまでの商談は、全ての版がこの値で読める。
  - 担当は、決めるときと替えるときだけ、今日在籍する従業員か、今日ある部署かを確かめ、違えば409の `opportunity_owner_unavailable` か `opportunity_organization_unavailable` で断る。退職した従業員や無くなった部署が担当の商談も、ほかの項目を直せる。担当を持つ商談を書くには `COMPANY_TIME_ZONE` の設定が要る。
  - 関係者は、人物の識別子（`person_id`）と、200字までか `null` の役割（`role`）の並びで、先頭を主な相手とする。人数では断らない。関係者のいる商談を書くには、いつも機能 `person` と権限 `person:read` が要る（403の `person_reference_forbidden`）。記録の無い人物は409の `opportunity_stakeholder_unavailable`、同じ人物の重なりは400で断る。
  - 一覧は `owner_employee_id` と `organization_unit_id` でも絞れ、`search` は関係者の人物の識別子にも一致する。
  - 商談のどれかの版の関係者になった人物は、商談を消すまで消せない（409の `person_referenced`）。
  - Coreの `RecordOpportunity` を直接呼ぶ利用側は、三つの項目のほか、担当の従業員が在籍しているか（`isOwnerActive`）、担当の部署があるか（`isOrganizationUnitActive`）、関係者が全て記録されているか（`areStakeholdersKnown`）を渡す。担当が無ければ `false`、関係者がいなければ `true` でよい。`DeletePerson` を直接呼ぶ利用側で商談を使うものは、`IsPersonReferencedByOpportunities` の答えも `isReferenced` に含める。
- 互換性のない変更。商談の段階を、会社が登録して決める台帳にした（`.docs/decisions/035-company-defined-opportunity-stages.md`）。更新の前に、名前が `opportunity_stages` で終わるmigrationを当てる。
  - 段階は、名前、終わりの種類（`outcome`。進行中の `open`、受注の `won`、失注の `lost`）、確度、並び順、使うかどうかを持つ。APIは `GET`・`POST /api/commerce/opportunities/stages` と `DELETE /api/commerce/opportunities/stages/:stage`、MCPは `opportunity_stage_records`、`opportunity_stage_save`、`opportunity_stage_delete`。何も記録していない会社は、最初の段階を登録するまで商談を作れない（409の `opportunity_stage_unavailable`）。
  - 段階を登録し、直し、消すには、新しい権限 `opportunity:stage` が要る。確度は会社の見通しをすぐ変え、これまでも商談の権限では変えられなかった（`target:write` が要った）ため、商談を直す権限（`opportunity:write`）とは分ける。用意しているシステム管理者のロールには、migrationが権限を付ける。自分で作ったロールには、段階を決める人のものに足す。
  - 商談の `stage` は、段階の識別子の `stage_id` になる。`expected_close_on` は `close_on` に変わり、終わった商談ではその日を表す。一覧は `stage_id` で絞れる（MCPの `opportunity_records` も同じ）。
  - どの段階からでも始められ、どの段階へも移れる。受注の段階には取引先と期日が要る（422の `opportunity_won_incomplete`）。失注の理由は省け、長さの上限も無くした。失注でない段階に付けると422の `opportunity_loss_reason_unexpected` で断る。取引先の差し替えを断る符号は、`invalid_opportunity_transition` から `opportunity_customer_fixed` に変わる。
  - 見積は、失注の段階にいない商談なら出せる。最初の段階でも、受注の段階でも出せる。
  - 期間ごとの確度（`/api/commerce/targets/probabilities`、MCPの `target_probability_records`、`target_probability_save`、`target_probability_delete`）を無くした。見通しは段階の確度で計算し、確度が無いという理由では断らない。見通しと写しの `probability` と、写しとの比較の `probability_revision` は無くなり、数えた商談の行は `stage` の代わりに `stage_id` と `stage_name` を持つ。受注の段階の商談は、確定した受注が無ければ全額を見込みに数える。
  - 見通しは、期間の商談か受注が500件を超えても断らない（`target_outlook_too_large` は無くなった）。写しは、一つの記録に入らない大きさのときだけ413の `record_too_large` で断る。写しの一覧は合計だけを返し、数えた商談と受注の行は `id` を指定したときに返す。比較は、新しい20件に限らず全ての写しを返す。
  - このmigrationは、商談か期間の確度の記録がある会社に、前の五つの段階を行として足し、商談の全ての版をその段階に結ぶ。取消は、失注の種類の段階になる。受注の段階は足さないので、当てた後に登録する。段階の確度には、最後に記録した期間の確度を写す。一つも無ければ0になるので、当てた後に確かめて直す。
  - 見通しの額は、写した確度と同じ期間の目標では変わらない。違う期間の目標は、写した確度で計算し直すので額が変わる。確度が無くて断られていた目標（`target_probability_unavailable`）にも、見通しが出るようになる。前の額を残すなら、当てる前に見込みの写しを取る。
  - 期間ごとの確度の履歴と、最後に記録したものでない期間の確度は残らない。要るなら、当てる前に書き出す。これまでの見込みの写しは、数えた商談の行と使った確度、額を変えずに読める。
  - 当ててから新しい版を配備するまで、前の版では商談と見積の書き込み、受注の確定、営業目標の見通し、写し、確度が失敗する。続けて配備する。前の版には戻せないので、先にデータベースの写しを取る。
  - Coreの `RecordOpportunity` を直接呼ぶ利用側は、`opportunityStageRepository` も渡す。`ReadForecastOpportunities` と `ReadConfirmedOrderTotals` は `limit` を受け取らず、`truncated` と、バッチを取り消す文の `guard` を返さない。
- 権限を、本人に付けたロールと、部署とチームに付けたロールを合わせた一つのviewから読むようにした（`.docs/decisions/034-give-roles-to-departments-and-teams.md`）。グループに付けたロールは初めは無いので、だれの権限も変わらない。
  - 更新の前に `system_group_role_bindings` を作るmigrationを当て、続けて配備する。前の版のWorkerは、当てた後もそのまま動く。新しい版は、当てる前には権限を読めず、全ての要求を断る。
- 部署とチームにロールを付けられるようにした。APIは `GET /api/company/unit-roles` と、`PUT`・`DELETE /api/company/units/{unit}/roles/{role}`、MCPは `company_unit_roles_list`、`company_unit_role_save`、`company_unit_role_delete`。部署に付けたロールはその下の部署の人にも効き、チームに付けたロールはそのチームの一員だけに効く。
  - `iam:write` か `system:admin` を含むロールは付けられず、付いたロールにこの二つを足す `PATCH /api/system/roles/{roleId}` は409で断る。
  - ロールの付いたチームに自分を足すと、403の `self_assignment` で断る。
  - `GET /api/system/accounts/{accountId}/role-bindings` に、部署とチームから来たロールと、どこから来たかの `group_id` が加わる。本人に付けたロールは `null` になる。
  - 本人が見る `GET /api/company/current-profile` の `role_keys` に、部署とチームから来たロールも入る。`GET /api/system/accounts` の `role_keys` は、本人に付けたロールだけのまま変わらない。
- 付けてから外したロールを消そうとすると、503でなく409の `role_in_use` で断る。割り当ての記録が残るので、一度でも付けたロールは、これまでも消せなかった。
- パスキーの招待の発行し直し（`POST /api/system/accounts/{accountId}/passkey-enrollments`、MCPの `account_passkey_enrollments_create`、CLIの `accounts passkey-enrollments create`）を、相手の権限を全て自分も持つ管理者に限り、足りなければ403の `forbidden` で断る。パスワードの再設定と同じ条件になる。これまでは `iam:write` だけで、自分より強い人の招待を受け取り、その人としてサインインできた。運用者が `BOOTSTRAP_TOKEN` で行う復旧は変わらない。
- 互換性のない変更。従業員の登録（`POST /api/company/employee-registrations`、CLIの `employees register`）で、ロールを選ばずに登録できるようにした。`role` を省くか `null` にすると何も付けず、応答の `role` も `null` になる。`member` を選ぶときも `employee:assign_role` が要るようになった。外部の識別子の取り込み（`POST /api/company/external-identity-imports`）でも、新しい人の `initial_role_id` を省ける。雇用が無いときに断る理由は `employment_and_role_required` から `employment_required` に変わる。
- 互換性のない変更。チームに人を足す操作（`PUT /api/company/units/{unit}/members/{account}`）の危険度を中から高に上げ、自律のAIからは断る。
- 互換性のない変更。どの種類のファイルも添付として預かる（`.docs/decisions/033-accept-any-file-and-serve-it-inert.md`）。PDF、JPEG、PNG、HEIC に限る確かめを外した。
  - 本体を返す `GET /api/system/attachments/:attachment` と `GET /api/work/tasks/:task/evidence/:attachment` の `Content-Type` は、いつも `application/octet-stream` になる。申告された元の種類は `X-Attachment-Content-Type` で返す。`Content-Security-Policy: sandbox` を足し、`Cache-Control` は `private, no-store, no-transform` になる。種類で表示を分けている利用側は、読む見出しを替える。
  - 種類の書式が崩れていれば、`attachment_content_type_invalid` で断る。`attachment_content_type_not_allowed` は無くなった。申告が無ければ `application/octet-stream` として記録する。
- 添付を紐付ける件数の上限を外した。契約の原本と仕訳の証憑の1回10件、仕訳の証憑の合計50件、規程の原本の1回10件（合計20件は残る）、作業の成果の証拠の20件、1回の消去の1,000件。紐付けは、件数によらず、読む文、確かめる文、結ぶ文を一つずつで済ませる。
  - 作業の三つの表（`tasks`、`task_revisions`、`task_evidence`）を作り直す移行が付くので、新しい版を配備する前に当てる。行、番号、索引、trigger、外部キーは変わらない。前の版は、移行の後の表でもそのまま動く。
  - 監査に残す変更の前後は、それぞれ65,536バイトから240,000バイトまでになった。超えたときは、503でなく413（`audit_too_large`）で断る。作業の版では413（`work_item_too_large`）で断る。
  - 消去の台帳（`ops:attachments:erasure-ledger`）は、1,000件を超える消去も写し、当て直しはD1の一文の上限に収まる数に分けて流す。途中で止まったら、初めから流し直せる。
- 件数と文の長さの上限のうち、業務か安全の理由の無いものを外した（`.docs/decisions/032-keep-only-limits-with-a-reason.md`）。これからは、要求の本文の大きさ（1,000,000バイト）だけで断る。これまで受け付けた入力は、全て同じように受け付ける。
  - 見積、受注、購買の明細50行、請求書の `order_line` と案件の `line_number` の50、見積の `terms` の2000字、契約の `terms` の4000字、契約の義務50件と原本50件、購買の受領、検査、不適合、協議の各20件。明細と割当の数量の1,000,000、購買の従業員数の100,000,000、契約の自動更新の120か月も外した。
  - 申請の本文と、申請の書式（`schema_json`）の1万字。見積、購買、勤務、採用の内定の案が自分で本文を測るのもやめ、失敗の符号 `purchase_terms_too_long` と `recruitment_offer_terms_too_long` は無くなった。
  - 商品のプラン50件と価格100件。勤務の休憩は、打刻の48回と訂正の64回。
  - 請求書の明細と税額の計算の1000行、一件の入金の消し込み100件。請求と入金の四つの表を作り直す移行が付くので、新しい版を配備する前に当てる。行、番号、索引、trigger、外部キーは変わらない。前の版は、移行の後の表でもそのまま動く。
  - 要求の本文は受け付けても、版がデータベースの一行に入らないときは、500でなく413（`record_too_large`）で断る。
- 受注から作る請求書の交付で、請求済みの明細の確かめを速くした。明細の数の二乗で増えていた時間が、数に比例するようになった。
- 社外の連絡先に、FAX、住所の都道府県と市区町村、電話を断られた記録を足した（`/api/external/contacts`、MCPの `external_contact_save`）。更新の前に、連絡先の版の表を作り直すmigration（`contact_channels`）を当てる。行、版、履歴は変わらず、足した項目は省ける。
  - 手段の種類に `fax` が増える。種類を決め打ちで読む利用側は直す。
  - 住所の `region` と `city` に、都道府県か州と市区町村を分けて持てる。その先の行（`lines`）は、どちらかがあれば空でよく、4行までの上限も無くした。これまでの住所は、全体が `lines` に入ったまま読める。
  - 電話番号に、電話を断られた日と理由（`call_refusal`）を残せる。一度記録したら消さず、日を前に戻さない。記録のある連絡先を、記録を省いて直すと409の `contact_call_refusal_removed` で断り、消すと `contact_consent_retained` で断る。
  - 電話とFAXの番号は、全角の数字と記号を半角に、ダッシュや罫線をハイフンにし、見えない文字を除いて保存する。これまでに全角の数字で保存した番号は、直して保存するまで完全一致で探せない。
  - これまでの版の応答には、`call_refusal` と住所の `region`・`city` が現れない。無いものは `null` と同じに読む。
- 社外の連絡先を、メールアドレスか番号の完全一致で探せるようにした（`GET /api/external/contacts?value=`、MCPの `external_contact_records` の `value`）。大文字と小文字、番号の区切りの記号の違いは無視する。持ち主で絞る一覧と、人物、組織、所属、部署を消す前に連絡先からの参照を確かめるときも、連絡先の全件を読まずに索引で引く。
- 社外の組織、取引先、社外の所属に、省ける項目を足した。省いた版は前の版の値を引き継ぎ、`null` で外すので、項目を知らない利用側が保存しても消えない。一度も入れていない記録の応答には、項目が現れない。
  - 社外の組織に、ウェブサイト（`website`）、都道府県か州（`region`）、業種（`industry`）、従業員数（`employee_count`）、資本金（`capital_yen`）、設立の年（`established_year`）を足した（`/api/external/organizations`、MCPの `external_organization_save`）。自社が調べた値で、取引の規模の判定には使わない。
  - 取引先に、担当の従業員（`owner_employee_id`）を足した（`/api/external/counterparties`、MCPの `counterparty_save`）。決めるときと替えるときに在籍を確かめ、違えば409の `counterparty_owner_unavailable` で断る。一覧は `owner_employee_id` で絞れる（MCPの `counterparty_records` も同じ）。担当と理由だけを替えた版が足されても、前の版を指す見積、契約、購買、請求などはそのまま進められる。更新の前に、索引を足すmigration（`counterparty_owner`）を当てる。
  - 社外の所属に、登録していない部署の名前（`department_name`）を足した（`/api/external/affiliations`、MCPの `external_affiliation_save`）。登録した部署を指す所属は持てない。
  - Coreの `RecordCustomer` を直接呼ぶ利用側は、担当の従業員が在籍しているか（`isOwnerActive`）を渡す。担当を指定しなければ `false` でよい。
- まだ取引の話になっていない相手を、リードとして記録できるようにした（機能キー `lead`、権限 `lead:read` と `lead:write`、危険度は中）。使うには、更新の前にリードの表を足すmigrationを当て、機能を有効にし、営業のロールへ権限を付ける。用意しているシステム管理者のロールには、migrationが権限を付ける。
  - APIは `GET`・`POST /api/marketing/leads` と `DELETE /api/marketing/leads/:lead`、MCPは `lead_records`、`lead_save`、`lead_delete`。一覧の続きは、応答の `next_after` を `after` に渡して読む。
  - 重複は、残さない方を対象外にして残した方を指す。断られて対象外にするリードには、電話か宣伝のメールを断られた記録が要る。重複にするときは、残した方もその記録を持つ。この記録か宣伝のメールの同意を持つリードは消せない。
  - リードが指す社外の組織は、消そうとすると409の `organization_referenced` で断る。
  - Coreに分類 `marketing` を足した（`@open-base/core/marketing/*`）。`DeleteOrganization` を直接呼ぶ利用側でリードを使うものは、`IsOrganizationReferencedByLeads` の答えも `isReferenced` に含める。
- MCPの `opportunity_records`、`opportunity_save`、`opportunity_delete` の説明から、商談をリードと呼ぶ言い方を外した。動きは変わらない。
- 互換性のない変更。活動（`/api/commerce/activities`、MCPの `activity_records`、`activity_save`、`activity_delete`）を、商談に限らず使え、予定も置ける形に作り替えた（`.docs/features/commerce/activities.md`）。更新の前に、名前が `activity_records` で終わるmigrationを当てる。
  - 活動が指す相手と用件は `references` の並びで渡す。社外の人物、組織、商談、契約のうち一つ以上を指し、同席した従業員も足せる。`opportunity_id` はなくなり、商談の無い活動も記録できる。指す記録は後から替えられ、失注か取消の商談の活動も新しく記録できる。
  - `status` は `planned`、`done`、`cancelled` の三つになる。`recorded` は `done`、`void` は `cancelled` に当たる。済みの電話には、結果の `outcome` を付けられる。
  - `occurred_at` の代わりに、日の `activity_on` と、省ける `starts_at`、`ends_at` を使う。担当の `owner_employee_id` と場所の `location` も持てる。無い項目は `null` にして全ての項目を送る。`reason` は受け取らない。
  - 本文の3,000字の上限をなくした。一覧は先頭の500字（`notes_excerpt`）を返し、`id` を指定すると全てを返す。
  - 直した履歴は残らない（`.docs/decisions/030-keep-only-the-current-row.md`）。一覧の `history` はなくなり、削除の応答から `deleted_revisions` がなくなる。
  - 一覧は、指す記録（`reference=person:<ID>` の形で繰り返せる）、担当、状態、種類、結果、期間で絞れる。文字の検索には、記録、担当、1年までの期間のどれかが要る。商談のIDを `search` に渡していた利用側は `reference=opportunity:<ID>` に替える。
  - 一覧の並びは、記録のIDの順から、日の新しい順（予定だけを選ぶと早い順）になる。各行の `record_id`、`actor_account_id`、`recorded_at`、`request_id` は無くなり、`id` と、作った人と最後に直した人の `created_by_account_id`、`created_at`、`updated_by_account_id`、`updated_at` を返す。
  - `activity` は `opportunity` を有効にしなくても使え、`opportunity:read` を求めない。活動が指す種類ごとに、その台帳の参照権限が要る。
  - 活動が指す社外の人物と組織も、活動を消すか付け替えるまで消せない（`person_referenced`、`organization_referenced`）。
  - このmigrationは、活動の最新の内容と商談への結び付き、作った人と最後に直した人を新しい表へ移し、`activity_catalog_revisions` を消す。前の版と理由は残らない。要るなら、当てる前に書き出す。活動の日には、前の `occurred_at` に書かれた日付を使う。今日より後の日付の活動も `done` で移り、次に直すときに日か状態を直すまで422の `activity_done_after_today` で断る。当ててから新しい版を配備するまで、前の版では活動の読み書きと商談の削除が失敗する。続けて配備する。
- 互換性のない変更。人事発令、雇用、所属、責任、部署を、会社の台帳だけで計算するようにした（`.docs/decisions/029-compute-personnel-actions-from-the-ledger.md`）。同じ事実を二重に持っていた期間の表、台帳と結び付ける表、一度きりの移行の表など28の表と、そのtriggerを消す。会社の台帳の表だけを写す利用側は、ほかの会社の表を写さずに済む。
  - 更新の前に `0090_company_one_time_records.sql` と `0091_company_ledger_only.sql` を当て、すぐ配備する。前の版のWorkerは消した表を読むので、当ててから配備が終わるまで会社の操作は失敗する。前の版には戻せないので、先にデータベースの写しを取る。
  - 二つのmigrationは、消す表にしか無い事実が台帳に全部あることを確かめ、一件でも足りなければ `CHECK constraint failed: missing = 0` で全体が止まって元のまま残る。止まるのは、台帳に記録の無い従業員、雇用、所属、上長、責任、部署、部署の操作、Accountとの対応と、会社の暦、雇用の属性に行が残っているとき。足りない記録は、前の版の会社のAPIで台帳に登録してから、もう一度当てる。
  - 会社の初期化は一つの変更になり、応答の `organization_revision` は3でなく1を返す。最上位の組織は、コード `COMPANY`、初めから会社名で始まる。最初の雇用も、ほかの発令と同じように訂正できる。
  - 従業員の登録で会社の版が進む数は、2でなく1になる。発令、部署の変更、所属、上長、責任の変更は、保存ごとに組織の版を一つ進める。会社のAPIから書いた上長と責任の変更も進める。
  - 発令を確かめてから確定するまでの間に会社の別の変更が保存されると、関わりが無くても409の `personnel_action_stale` で断る。APIとMCPは一度だけ自分で実行し直す。Coreを直接使う利用側は、確かめる所からやり直す。
  - 発令が作る上長の関係を、部署ごとでなく所属ごとに分けた。同じ部署の主務と兼務に別の上長を置ける。退職しても、ほかの上長へ替わることが決まっている先の期間は残る。上長の関係の従業員を変える変更は、422の `owner_changed` で断る。
  - 発令が作った責任も、会社のAPIから持ち主と範囲を変えられる。
  - 台帳に無い記録のための符号 `unconnected_employee` はもう返らない。発令の訂正は、元の発令が台帳に版を残していなければ409の `personnel_action_unavailable` で断る。今と同じ上長や役職を指定した発令と、会社のAPIで雇用を変えたときに残る発令が当たる。正しい内容は、新しい発令か会社のAPIで記録する。
  - 訂正をもう一度訂正すると、最初の発令までの版を全て外してから、直した内容を当てる。これまでは直前の訂正だけを外したので、誤っていた最初の発令の期間が履歴に戻ったり、退職日や休職日を後ろへ直せずに断ったりしていた。
  - 発令を断る409の符号が一部変わる。勤務していない上長は `manager_not_active` から、責任を持つ部署からの異動と所属の終了は `assignment_period_conflict` から、`personnel_action_invalid_transition` になる。所属を始める発令で上長が輪になるときは `manager_cycle`、同じ発令をもう一度訂正したときは `personnel_action_already_corrected` になる。
  - 休職と、部署の責任を始める発令で、上長の関係が外れなくなった。後に再入社や次の所属がある退職と所属の終了も訂正できる。
  - `GET /api/company/employee-lifecycle/{code}/state` の所属の `starts_on` と `ends_on` は、上長の変更で分かれず、所属の期間を返す。`period_id` は台帳の記録のIDになる。
  - 会社の状態を読む途中で会社の版が進んでも、`organization_revision_conflict` で断らず、読めた版で答える。一人の氏名や電話番号が壊れていても、ほかの人の参照は止まらない。
  - 判断資格の証拠から `lifecycle_assignment` をなくした。`subject_assignment` の項目は `_` 区切りの名前になり、上長を含まない。
  - `GET /api/company/my-profile` と `GET /api/company/employee-directory/{code}` の `profile` は、必ず値を返す。
  - Core の利用側が読んでいた `ReadEmployeeLifecycle`、`ReadOrganizationWorkforceSnapshot`、`CompanyResponsibilityJournal`、`PublishedInitialWorkforce`、`ValidateOrganizationChange` は無くした。一日の会社の状態は `ReadWorkforceDay`、組織単位の期間は `ReadOrganizationUnits`、会社の変更の文は `CompanyResourceJournal` を使う。
- 持ち主が一員を決めるチームを作れるようにし、部署とチームを非公開にできるようにした（`.docs/decisions/028-keep-teams-beside-departments.md`）。APIは `/api/company/units` と `/api/company/my-unit-access`、MCPは `company_units_list`、`company_unit_show`、`company_team_create`、`company_team_update`、`company_unit_privacy_update`、`company_team_member_save`、`company_team_member_remove`、`my_unit_access`。会社を閲覧できる人が使え、部署の非公開と、ほかの人のチームの変更には `org:manage` が要る。
  - 更新の前に `0089_company_teams.sql` を当て、続けて配備する。`company_units` に列を足し、`company_unit_members` を作る。部署の行は変わらない。
  - 用意している業務の記録は、まだ集まりに置けない。利用側が記録を集まりに置くときは、Core の `ReadUnitAccess` で、読めない集まりと置ける集まりを読む。
  - 無くなった部署の行を `company_units` から消さず、`archived_at` を付けて残す。この表を直接読む利用側は、`membership = 'appointed' AND archived_at IS NULL` で今の部署に絞る。
- 名簿、社員番号での参照、サインインの在籍の確かめ、組織の木、部署の一員、本人の所属、上長の線、直属の部下を、会社の今日の状態を写した表から読むようにした（`.docs/decisions/027-keep-todays-company-state-as-a-copy-of-the-ledger.md`）。人と履歴が増えても遅くならない。写しは、会社の変更と同じ単位で直り、日付が変われば5分ごとの定期の処理が作り直す。写しが古い間は台帳から読むので、答えは変わらない。
  - 更新の前に `0088_company_today.sql` を当て、続けて配備する。`company_employees` の `official_name` を `name` に、`employee_code` を `code` に変えるので、前の版のWorkerは従業員を読めなくなる。表は空で始まり、最初の変更か定期の処理が、台帳から埋める。
  - 会社の変更に、会社の時間帯（`COMPANY_TIME_ZONE`）が要る。無ければ、変更を保存せずに断る。
  - 社員番号を、同じ日に二人へ付ける変更を、保存の前に422の `period_overlap` で断る。
  - 取り込んだ古い記録に食い違いがあっても、組織の木、部下、上長の線は全体が失敗せず、読める記録だけを返す。
  - 部署の責任者を、人事発令だけでなく、台帳に直接書いた責任の割当からも読む。その人は、部署への入社の申請を出せる。
  - 部署の一覧と組織の木は、コードの順に並ぶ。
- 従業員の詳細（`GET /api/company/employee-directory/{code}`）に、外部のアカウントの一覧 `external_accounts` を足した。
  - `status` が、雇用がまだ始まっていない人と雇用の無い人に `active` を返していたのを、名簿の一覧と同じ `inactive` に直した。
- 会社の変更の保存が、台帳の大きさで遅くならなくなった。会社の版を進めるたびに台帳の全体を見直すtriggerを外し、参照先の有無、期間の重なり、上下の輪を、保存の前に、触れた記録とその参照先だけで確かめる。更新の前に `0087_company_ledger_guards.sql` を当て、続けて配備する。前の版のWorkerのままでは整合が確かめられないので、当ててから配備が終わるまで会社の変更をしない。台帳の行は変わらない。
  - 断る条件は、次のほかは変わらない。
    - 取り込んだ古い食い違いがあっても、それを広げない変更は通す。
    - 二人の社員番号を一つの変更の中で入れ替えられ、期間が重ならなければ、同じ番号を後の人に付けられる。
    - 上長がいる所属の、主務と兼務の別を変えられる。
    - 台帳に直接書いた上長の関係と部署の責任者も、所属に覆われていれば、所属だけを終える変更と、所属の外へ延ばす変更を断る。
    - 外部のアカウントと役員の任期を、人物の記録が終わった後まで続ける変更を断る。
    - 等級の割当を取り消さずに、その雇用を取り消す変更を断る。
  - 拠点、事業場、役職、合議体などのコードが重なる変更は、503ではなく422の `invalid_resource` で断る。
  - 断った理由の符号が、`invalid_resource`、`invalid_organization` の代わりに、`reference_not_covered`（参照先の期間が足りないか、参照先が取り消されている）、`employer_not_covered`（雇用主の期間が足りない）、`period_overlap`（期間が重なる）、`hierarchy_cycle`（上下が輪になる）、`owner_changed`（変えられない持ち主を変えた）、`account_link_in_use`（アカウントか従業員が別の相手と結び付いている）になる。HTTPの状態は422のまま。符号で分けている利用側は直す。
  - 会社の台帳へSQLで直接書くと、整合は確かめられない。取り込みはAPIかCoreの操作を通す。
- ほかの台帳から取り込んだ古い雇用が、決まりの4種の外の雇用形態を持っていても、雇用の一覧、履歴、人事の照会が全体で失敗しなくなった。値は取り込んだまま返る。書くときは今までどおり4種を求めるので、次の版で直す。
- 互換性のない変更。添付を、添付と保全の表だけで使えるようにした（`.docs/decisions/025-keep-attachments-in-their-own-tables.md`）。更新の前に `0084_attachment_preservation_records.sql` と `0085_attachment_scan_state.sql` を当てる。どちらも、写せない行があれば全体が止まって元のまま残る。
  - `0084` は、保全の表の、監査の表への外部キーを外し、監査の記録のIDだけを残す。記録の引退で凍結したままの添付と、記録の保全の申請が指す紐付け前の添付を、期限の無い保全に直す。要らなければ、保全を解放する。
  - `0085` は、検査の状態、理由、時刻を添付の行へ移し、`system_attachment_scans` を無くす。この表を読む利用側は、`system_attachments` の `scan_state`、`scan_reason_code`、`scanned_at` を読む。当ててから新しい版を配備するまで、前の版では添付を預ける、取り出す、紐付ける操作が失敗する。続けて配備する。
- 添付を預ける本人が今も有効かを、予約と確定の両方で確かめるようにした。預ける途中でアカウントが止まったか、サインインや資格が切れたか取り消されたときは、401で断る。自分の添付には権限が要らないので、権限が変わっただけでは断らない。行の保存の応答が途切れたときは読み直し、書けていれば成功にする。
- 紐付け前の添付の取り出し（`GET /api/system/attachments/:attachment`）で、保存先から読めないとき、行を読めないとき、暗号化に使った版の鍵が配備に無いときは、404や500でなく503を返す。
- 紐付かない添付の掃除で、消せなかった添付を次の回の後ろへ回すようにした。同じ添付の失敗が続いても、残りの添付を消せる。
- 添付の保存先で、`att/` の下でないキーを読み書きしないようにした。
- 添付の閲覧、保全、消去の監査の補足に、要求のIDを足した。保全の監査には版も入る。消去の実行の監査は、案件のID、番号、内容の要約を、許した資格の欄でなく補足に残す。
- 個人データの消去の権限の無い人には、申請の範囲の誤りや案件の有無より先に、403を返す。
- 互換性のない変更。Core の添付の処理は、権限を確かめない。入口が確かめ、`withRevisionAccess` で渡す。
  - 行の読み書きを `AttachmentEntity` と `AttachmentRepository` にまとめた。`AttachmentAdapter`、`AttachmentScanAdapter`、`AttachmentScanEntity`、`StoreEncryptedAttachmentAdapter`、`AttachmentReadGuardAdapter`、`SystemAttachmentEvidenceRepository`、`AttachmentPreservationAuthorizationAdapter` は無くした。
  - `StoreAttachment` と `ScanAttachment` は `AttachmentEntity` を返す。検査の状態は `scan` でなく `scanState` で読む。`ScanAttachment` には検査器（`scanner`）を渡す。紐付け前の添付は `ReadUnlinkedAttachment` で取り出す。
  - `SystemAttachmentEvidence` の失敗の符号は、預かりを終えていないか消去した添付なら `attachment_unavailable` の代わりに `attachment_changed`、行を読めないときは `attachment_evidence_unavailable` の代わりに `attachment_read_failed` になる。種類（`kind`）とAPIの応答は変わらない。
  - 消去の `AttachmentErasureRequestAdapter`、`AttachmentErasureDecisionAuditAdapter`、`ExecuteAttachmentErasureAdapter` は、`authentication`、実行する人、時刻を受け取らず、主体から読む。
  - `AttachmentReconciliationAdapter` を無くした。照合は `ReconcileAttachments` が結果を返し、実行の記録は `SystemBatchJobRunAdapter`、知らせることは入口が受け持つ。
  - `AuthorizeAuditPolicy` の名前を `AuthorizeAdministratorOperation` に変えた。動きは変わらない。
- `RevisionAccess` の `audit` に、理由の符号（`reasonCode`）と記録のID（`eventId`）を渡せるようにし、版（`revision`）を省けるようにした。`audit` を自分で作る利用側は、渡された値を残す。
- 評価の判断待ちの一覧（`GET /api/talent/reviews/sheets?scope=inbox`、MCPの `review_sheets_list`）を、評価期間と、今判断できるかで絞ってからページを切るようにした。これまでは切った後に絞ったので、続きがあるのに件数が足りないか、空のページが返った。`offset` と `next_offset` は、絞った後の並びで数える。
  - 全員の承認を待つ段階で、判断を終えた人とその代わりの人の一覧から、その評価票が外れる。これまでは、もう一度判断すると409になる評価票が残っていた。
  - Core の `ReviewInboxAdapter` は、`list` の代わりに `execute` を持つ。
- 互換性のない変更。Core の評価は、操作する人の本人確認、権限、在籍を自分で調べない。入口が確かめ、権限の集まりを `ReviewSession` の `actor.permissions` で、確かめる文と要求のIDを `withRevisionAccess` で渡す（`packages/core/README.md`）。`ReviewAccessAdapter` の `prepare` はなくなり、`read` は確かめる文だけを返す。
  - 評価のAPIは、評価票や期間を探す前に、操作の権限と在籍を確かめる。権限の無い人には、無い評価票を指定しても、404でなく403を返す。
  - 権限と在籍で断る応答は、ほかの業務と同じく `error` だけになり、`code` は付かない。会社の資格を読めないときの503の符号は、`company_authority_unavailable` から `employment_unavailable` に変わる。
- 作業の依頼の版を保存するtriggerが、アカウント、主体、機械の資格、再認証、ロール、監査の表を読まないようにした。更新の前に `0086_task_revision_checks.sql` を当てる。`tasks`、`task_revisions`、`task_evidence` を作り直し、主体と監査への外部キーを外す。行は変わらない。同じ条件は、これまでどおり保存と同じバッチで確かめ、受け付けてから保存するまでに資格を失った人の変更は、何も残さずに403で断る。APIとMCPの入力は変わらない。応答は二つだけ変わる。同じ版を同時に変えて負けた側は、403でなく409になる。証拠を読む途中で資格を失った人は、503でなく403になる。
  - 作業の監査に残す内容が変わる。`authorization_json` に、変更を許した権限の `permission` が増え、`recovery` は変更の後（`after_json`）だけに残る。`metadata_json` に、版と要求のIDが入る。変更の前後から、指示と受入基準（`instructions`、`acceptanceCriteria`）を外した。どの版でも同じ内容で、依頼と版に残っている。
  - 互換性のない変更。Core の `SystemWorkAuthorizationAdapter` をなくした。`SystemWorkAuthorization` は `assertions` を持たず、確かめる文と監査は `withRevisionAccess` で渡す。直前の本人確認を済ませたかは `isReauthenticated` で渡す。`CreateSystemWorkItem` と `RequestSystemWorkHandover` は、入口が読んだ担当者か引き継ぎ先を `recipient` で受け取る。組み立て方は `packages/core/README.md` にある。
  - 再認証の印（`stepUpGrantId`）が無い承認、差し戻し、引き継ぎ、取消の版も、Core で保存して読める。このリポジトリのAPIは、これまでどおり再認証を求める。
  - `RevisionAccess` の `audit` に、監査のID（`eventId`）を渡せるようにした。`audit` を自分で作る利用側は、渡されたIDで残す。
- 互換性のない変更。`system:admin` が、会社の台帳のほかの権限を兼ねなくなった。`system:admin` でできるのは会社の初期化だけになり、会社の台帳の読み書きは、操作ごとの権限で決まる。
  - 用意しているシステム管理者のロール（`company:root`）には、足りなかった `employee:attributes:read` を `0082_company_open_identifiers.sql` で足す。用意しているどのロールも、これまでできたことが続けてできる。
  - 自分で作ったロールのうち、`system:admin` だけで会社の台帳を読み書きしていたものには、更新の前に権限を足す。会社、組織、定義の読み書きは `org:manage`、人と従業員の閲覧は `employee:read`、等級の履歴と確定した発令の閲覧は `employee:attributes:read`、従業員の編集は `employee:update`、人事発令の確定は `employee:lifecycle:apply`、役員等の任期は `officer:manage`、等級と役職の定義は `grade:manage` と `position:manage`。人と従業員の登録と取消は `org:manage` と `employee:lifecycle:apply`、等級の割当は `org:manage` と `employee_event:manage`、アカウントとの対応は `org:manage` と `account:manage` の両方が要る。足さないと403になる。
  - `employee:attributes:read` を権限の一覧に加えた。自分で作るロールにも付けられる。
- 従業員の登録（`POST /api/company/employee-registrations`、CLIの `employees register`）で、`iam:write` か `system:admin` を含むロールを渡すと、403で断るようにした。渡すときは、登録した後にロールの割当で付ける。外部の識別子の取り込みで、初めに付けるロールも同じにした。
- 会社の記録のIDを、UUIDに限らず、空白を含まない1から128文字（従業員、雇用、組織単位）か1から255文字（ほかの記録）にした。ほかの台帳から移すときに、元のIDを保てる。更新の前に `0082_company_open_identifiers.sql` を当てる。会社の表を9つ作り直す。行、索引、triggerは変わらず、写せない行があれば全体が止まって元のまま残る。
  - 会社の台帳、人事発令、申請、監査、通知は、UUIDでないIDの従業員も扱う。休暇、出退勤、施設予約、告知の確認など、ほかの業務には、従業員のIDを小文字のUUIDでしか扱えないものが残る。これらを使う従業員には、これまでどおりUUIDを使う。
- 雇用形態に、契約（`CONTRACT`）と業務委託（`CONTRACTOR`）を足した。登録、台帳、人事発令、初期化のAPIとMCP、CLIに効く。応答の値も増えるので、二つだけを想定して読む利用側は直す。
- 人物が外部のサービスで使うアカウントを、会社の台帳に記録できるようにした（`/api/company/person-external-accounts`、MCPの `company_person_external_accounts_list` と `company_person_external_accounts_save`）。提供元、場所、識別子の組は、取り消していないものの中で一つに限り、重なれば422の `external_account_in_use` で断る。`GET /api/company/changes` と `GET /api/company/capabilities` に、種類 `person-external-account` が増える。
- 会社の記録の変更の再送を、理由、記録、訂正、根拠だけで見分けるようにした。会社の版を読み直して送り直した同じ変更にも、最初の結果を返す。これまでは `company_command_conflict` の409になった。人事発令の再送は、対象、内容、読んだ三つの版（会社、従業員、組織）が同じときに見分ける。
  - 更新の前に確定した変更と発令は、前の決まりの値を残している。更新の後に同じ冪等キーで送り直すと、最初の結果の代わりに409を返す。結果は、台帳か発令の一覧で確かめる。承認を待つ人事変更の申請には効かず、続けて実行できる。
- 会社の記録の訂正に根拠を求める決まりを、Coreから入口へ移した。会社プロフィール、役員等の任期、組織の変更のAPIで、根拠の無い訂正は、これまでの422の代わりに400で断る。Coreを直接使う利用側は、根拠を求めるかを自分の入口で決める。
- 会社の台帳の変更を、Systemの監査にも残すようにした（`company.record.saved` と `organization_unit.record.saved`）。操作した人、許した資格、冪等キー、変えた記録の種類と件数を、変更と同じバッチで残す。監査を書けなければ、変更も保存しない。
- 会社の台帳へ書く人の権限を、保存するのと同じバッチでもう一度確かめるようにした。これまでは人事発令だけだった。受け付けた後に権限が変わった人の変更は、何も残さずに403で断る。
  - 人事発令を確定する途中で権限が変わったときの符号は、`forbidden` から `company_access_denied` に変わる。HTTPの状態は403のまま。
  - 人事変更の申請を最後に承認した人の権限が、発令を保存する前に変わったときは、承認だけが残る。もう一度承認すると、発令を確定する。
- 訂正した人事発令をもう一度訂正すると、期間のIDの並びによって、正しい内容でも503で断ることがあったのを直した。
- 人事発令に、発令した人が指定した内容を残すようにした。更新の前に `0083_personnel_action_input.sql` を当てる。`company_personnel_actions` に列の `input` を足すだけで、行は変わらない。前の発令の値は空のままになる。
- 互換性のない変更。Core の会社の保存（会社の記録、プロフィール、組織単位、従業員の登録、人事発令、人事変更の申請）には、書く主体が要る（`.docs/decisions/024-save-company-changes-with-actor-and-audit.md`）。`withRevisionAccess` で渡していない実行環境からは保存できない。
  - `ApplyDirectPersonnelAction` を、確かめる `PrepareDirectPersonnelAction` と、確定する `ApplyDirectPersonnelAction` に分けた。確定する方は、確かめた結果（`confirmed`）だけを受け取る。`authorizationAssertions` と、同じ冪等キーの発令が先に確定したときの読み直しをなくした。
  - `PersonnelActionPersistenceAdapter.write` は、発令だけを受け取る。`CreatePersonnelActionRequest` は `auditContext` を受け取らない。監査の情報は、主体の `audit` が持つ。
- 互換性のない変更。`RevisionAccess` の `audit` に、変更の前後（`before`、`after`）と補足（`metadata`）を渡せるようにし、`targetId` に `null` を許した。`audit` を自分で作る利用側は、渡された値を残す。Systemの監査に残す文は `PrepareChangeAudit` で作れる。
- 互換性のない変更。Core の `WorkforceIdValue.restoreOpaque` をなくし、`restore` にまとめた。`EmploymentTypeValue` は `company/kernel` へ移した。`FingerprintPersonnelActionService` は引数を一つのまとまりで受け取り、申請の指紋は `FingerprintPersonnelActionRequestService` で作る。
- 今も有効なアカウントを、view `system_active_accounts`（`account_id`、主体の種類の `kind`、`created_at`）から読むようにした。更新の前に `0080_active_accounts.sql` を当てる。通知の宛先、会社の判断の候補、承認の候補と判断する人の確認が、同じviewを読む。断る条件は変わらない。
  - 案件の閲覧と承認の確定で、読んだ後の変化を確かめる対象を、アカウントが有効な人のままかどうかに絞った。候補の人がパスワードを変えたり名前を変えたりしただけでは、ほかの人の閲覧や確定を断らない。
- 承認の表の縛りを緩めた。更新の前に `0081_workflow_scope.sql` を当てる。手続きと判断の候補の表を作り直すが、行は変わらない。
  - 手続きの名前（申請の書式のコード）に、点とコロンを使える。`device.register` のような操作の名前を、そのまま手続きの名前にできる。
  - 基盤の対象（`context` が `system`）の案件を、提案のほかの対象にも結べる。提案を対象にする案件は、これまでどおり系列と版が同じことを確かめる。
  - 一つの委任に、手続きの範囲と案件の範囲を同時に付けられる。判断を保存するときは、付けた範囲をどちらも確かめる。
  - Core の判断の候補の `eligibilityDigest` を `null` にできる。資格の根拠の要約を残していない前の記録を移すときに使う。
- 互換性のない変更。Core の承認を、案件を読む `FindWorkflowCase`、変化を文にする `PrepareWorkflowStart`、`PrepareWorkflowDecision`、`PrepareWorkflowCancellation`、`PrepareWorkflowReassignment`、`PrepareWorkflowGrant`、`PrepareWorkflowExecution`、保存する `SaveWorkflowCase` に分けた。文は Drizzle の組み立てのまま返すので、業務の書き込みと同じバッチに並べられる。使い方は `packages/core/README.md` にある。migration は無い。
  - `SystemWorkflow`、`StartSystemProcedure`、`CancelSystemProcedure`、`ApproveSystemTask`、`RejectSystemTask`、`ReturnSystemTask`、`ExecuteAuthorizedCase`、`DecisionTaskService`、`TaskApprovalGuard` は無くした。`AuthorizeCompanyProcedureDecision` は、`approvalGuards` の代わりに、次の段階の確かめも `guards` に入れて返す。
  - 段階を閉じる条件、次の段階を開く条件、状態の移り方を `WorkflowCaseEntity` の一か所にした。
  - 実行の許可を、出す時と使う時に分けて書ける。承認と同時に一人へ許可を出し、後で本人が期限までに一度だけ使う手続きを作れる。
- 互換性のない変更。Core の判断の委任を、`CreateDelegation`、`RevokeDelegation`、`ListDelegations` に分け、`SystemD1ProcedureDelegationAdapter` を無くした。`CreateDelegation` に、手続きと一緒に案件の対象と版（`subject`）を渡せる。
  - 任せる側か任される側のアカウントが今有効な人でなければ、409の `delegation account is not an active human` で断る。AIと機械に任せた委任は、これまで作れても判断には使えなかったので、作るときに断るようにした。期間の重なりは、これまでどおり409の `delegation period overlaps` になる。
  - 委任を読み書きできないとき、`/api/company/approval-delegations` は500でなく503の `delegation_unavailable` を返す。取り消す委任が無いときの404と、期間が重なるときの409は、本文に符号の `delegation_not_found`、`delegation_overlap` も返す。
- 互換性のない変更。Core の `BuildProcedurePublication` は、D1の文でなく Drizzle の組み立てを返す。D1の `batch` に並べる利用側は `toD1Statement` で変える。`SystemProcedureRepository` の `publish` は手続きの版だけを受け取り、`withGuards` は無くした。APIの動きは変わらない。
- 申請の要約値（`digest`）を、本文に加えて、系列、版、手続きの版、出した人にも結びつけた。本文が同じでも、出し直した申請は違う値になる。前に出した申請の値は変わらず、そのまま判断できる。
  - 申請の本文を、キーを並べ替えず、出した形のまま残す。前に出した申請の本文は変わらない。
  - 申請の版の履歴（`GET /api/system/proposals/{number}/versions/{version}`）は、本文と要約値を照らし直さない。どちらも、保存した後の書き換えをデータベースが断る。
- 同じ申請への判断、取り下げ、付け替えが重なると、後の要求は保存せず、入口が一度だけ実行し直す。これまでは、同じ段階の別の人の判断なら、読み直さずに全てを保存していた。二人の判断が重なっても、結果は変わらない。三人以上が同時に判断し、やり直しも別の判断と重なったときは、409の `decision_target_changed` で断るので、もう一度送る。取り下げと重なった編集は、409で断る。これまでは、取り下げた申請に次の版ができることがあった。
- 合議の段階で、最後の反対票によって必要な人数が揃い、承認に決まったときに、残りの段階を飛ばして申請を承認にしていたのを直した（`POST /api/company/application-requests/{id}/reject`）。次の段階を開く。次の判断者を決められなければ、422の `workflow_unresolvable` で断り、票を残さない。前に段階を飛ばして承認になった申請は、変わらない。
- 社外の人物の所属の開始日（`starts_on`）を、分からないときに `null` で記録できるようにした（`POST /api/external/affiliations`、MCPの `external_affiliation_save`）。名刺のように、今いることだけが分かる所属に、推測の日を入れずに済む。
  - 開始日の分からない所属は、始まりの無い期間として、同じ人物、組織の所属との重なりを断る。部署を指す所属と、異動の次の所属には、これまでどおり開始日が要る。
  - 一覧と履歴の `starts_on` が `null` になることがある。項目を文字列として読む利用側は直す。
  - `0078_affiliation_unknown_start.sql` が `affiliation_revisions` を作り直す。行は変わらない。開始日の無い所属を書いた後に前の版のコードへ戻すと、その所属を読めない。
- 互換性のない変更。社外の組織と部署は、保存、閲覧、削除の監査を残さなくなった（`.docs/decisions/015-work-records-leave-no-log.md`）。監査を書けないときも読み書きできる。個人の情報を持つ人物、所属、連絡先、メモと、危険度が中の取引先は、これまでどおり残す。これまでに残した監査は消えない。
  - Core の `OrganizationRepository` の `disclose` をなくした。`RegisterOrganization` は、版を足さなかった組織と、別々に見つかった組織を閲覧として残さない。
- Core の `RegisterOrganization` に、照合だけに使う外部リンクの `matchLinks` を渡せるようにした。外部リンクの種類の付け方を変えた後も、前の種類で登録した組織を見つけられる。渡した外部リンクは組織に足さず、冪等キーの要約にも入れない。省けばこれまでと同じで、APIとMCPの入力は変わらない。
- 社外の人物と組織の外部リンクの種類に、点と下線の区切り（`crm.region_account` など）と、100文字までを使えるようにした。これまではハイフンの区切りと64文字までだった。保存、登録、一覧の `link_kind` と、MCPの同じ項目に効く。`0077_external_link_kinds.sql` が `organization_links` と `person_links` を作り直す。行は変わらない。
- 社外の人物と組織の登録（`POST /api/external/people/registrations`、`POST /api/external/organizations/registrations`）で、版を足さずに終わった登録に使った冪等キーを、版を足す要求（`POST /api/external/people`、`POST /api/external/organizations`）に使うと、409の `idempotency_key_reused` で断るようにした。これまでは保存でき、一つの鍵が二つの依頼に答えた。
  - Core の `RecordPerson` と `RecordOrganization` は、`Deps` に登録の受付の `registrationsRepository` を受け取る。
- パスキーの追加と削除、端末の承認、セッションの一覧と失効は、ブラウザのcookieのセッションだけで受け付け、Bearerのtokenがあれば、cookieがあっても `BROWSER_SESSION_REQUIRED` の401で断る。これまでは、ほかの人のセッションのtokenを持つ人が、直前のサインインも失効も確かめられずに、その人のアカウントへパスキーを追加し、端末を承認できた。セッションの読み取りとログアウトは、これまでどおりBearerを使える。
- 判断者を付け替えた申請を、最後まで承認できない誤りを直した。これまでは、付け替えた後の判断者が最後の承認をすると500になり、申請は判断待ちのまま残った。残っている申請は、`0075_reassigned_task_approval.sql` を当てた後にもう一度承認すると終わる。
  - 却下が一つも無い判断の段を、却下で閉じる書き込みをデータベースが断る。候補が必要な承認の数より少ない段だけは、却下が無くても閉じられた。
- Core のコードを、TypeScriptの `lib` が `ES2023` のままでも型検査できるようにした。`company/organization` と `governance/shareholder` は、これまで `ES2024` が要った。
- 互換性のない変更。Core の `systemAccounts`（表 `system_accounts` の定義）を、`database/schema/system/identity/system-core` から `database/schema/system/identity/system-account` へ移した。アカウントを外部キーで指すだけの業務は、パスワードやセッションの表の定義を読み込まない。表とデータは変わらず、migration は無い。
- Core の `createContext`、`Context` の `env.DB`、`toD1Statement` などに、D1の束縛の代わりに `withSession` が返すsessionを渡せるようにした。型を、使う操作の `prepare` と `batch` だけの `D1Connection`（`lib/d1/d1-connection`）に狭めた。`c.env.DB` から `exec` や `withSession` を呼んでいた利用側は、自分の束縛から呼ぶ。
- 互換性のない変更。Core の `RevisionAccess` の `audit` は、並べた引数をやめて `{ targetType, targetId, revision, action }` を一つ受け取る。操作の名前（`action`）は省けず、版の保存も `<対象の種類>.record.saved` を渡す。監査に残る内容は変わらない。
- 評価の点の丸めが、小数の誤差でずれることがあった誤りを直した。整数のまま足して最後に割り、正規化点を小数2桁に四捨五入する。これまでは、ちょうど境目の値を切り捨てることがあり（76.225 が 76.23 でなく 76.22）、区分の点は `3.0100000000000002` のような値になった。自己評価の集計は読むたびに計算するので、前の評価票でも 0.01 変わることがある。判断の履歴に残した集計は変わらない。
- 差し戻された目標を直した下書きが、前の承認を指したままだった誤りを直した。前の評価者が、出し直す前の書きかけの目標を読めた。下書きの `approval` は常に `null` になる。前にそのまま保存した下書きにも効き、データの直しは要らない。評価者が差し戻しの要求を同じ冪等キーで送り直すと、本人が直し始めた後は、前の結果の代わりに404の `sheet_not_found` を返す。差し戻しは保存済みのまま変わらない。
- 評価票と評価期間の一覧を、索引の順に読むようにした。これまでは、一ページのために対象の行を全て読んで並べ直していた。`0076_review_list_order.sql` が索引を三つ足し、本人ごとの `review_sheets_owner` を作り直す。行は変わらない。
- Core の `createContext` に、監査の情報（`auditContext`）を持ち、ほかの部品が足りない実行環境を渡すと、監査の情報が落ちていた誤りを直した。組み立てた実行環境へ引き継ぐ。APIとMCPの動きは変わらない。
- 通知に送り主（アカウントと、送った時の名前）を残せるようにし、本文の上限を20,000字にした。更新の前に `0079_notification_sender.sql` を当てる。通知の三つの表を作り直し、届いた順、既読、非表示、範囲を残して写す。使っていなかった列の `action_url` は、値ごと消える。
  - APIとMCPの通知の一覧と詳細の応答に `sender`（`account_id` と `label`、無ければ `null`）を足した。`POST /api/system/notifications` と `POST /api/company/notifications` から送った通知には、送った人を残す。前に送った通知の `sender` は `null` になる。
  - `POST /api/system/notifications` の本文の上限を10,000字から20,000字にした。`POST /api/company/notifications` は5,000字のまま変えない。
  - 送る人の権限と資格を、保存と同じバッチで確かめ直す。これまでは、読んでから保存するまでの間に権限を外された人の通知も残ることがあった。
  - 同じ公開の鍵の再送は、中身も宛先も比べずに最初の通知を返す。これまでは、中身が違うとバッチごと失敗した。
  - Core の一覧、未読数、既読、非表示は、停止したアカウントの通知を無いものとして扱う。APIとMCPは、停止した人を前から断っている。
  - 保存や既読の応答が途切れたときは読み直し、書けていれば成功を返す。まとめて既読にする操作は、始めた後に届いた通知を未読のまま残す。
  - 題名と本文に、U+0080からU+009Fまでの制御文字と、対になっていないサロゲートがあれば断る。これまでは保存できた。
  - 参照先と範囲の識別子に、U+0000があれば `invalid_notification` で断る。これまでは、U+0000で始まる識別子の保存が、理由の無い失敗になった。
  - まとめて既読にした件数に、利用側が通知の表へ付けたtriggerの書き込みを数えない。これまでは、既読を別の表へ写すtriggerがあると、件数が倍になった。
- 消した告知と同じ識別子で作り直した告知も、掲載でき、対象者に知らせる。これまでは、前の通知と重なって `reference_unavailable` の409になった。
- 事故の期限の通知は、担当者を替えた後、新しい担当者にも届く。これまでは同じ期限に一度しか送れず、替えた後の依頼は `catalog_write_conflict` の409になった。応答の `publication_key` の末尾に担当者の従業員のIDを足したので、更新の前に知らせた期限も、更新の後の最初の依頼でもう一度届く。
- 通知の宛先のアカウントが、保存する直前に停止されたとき、事故の通知は `incident_assignee_unavailable`、規程の更新の通知は `regulation_renewal_owner_unavailable`、告知の掲載と督促は `announcement_audience_unavailable` の409を返す。これまでは、同時の変更とぶつかったときと同じ符号だった。
- 互換性のない変更。Core の通知を、届け先を持つ `NotificationMessageEntity` と `NotificationMessageRepository` にまとめた。通知を送るときは `PublishSystemNotification`、業務の書き込みと同じバッチに並べるときは `interface/operations/prepare-system-notification` の `PrepareSystemNotification`、読むときは `interface/queries/notification-inbox` の `NotificationInbox` を使う。`SystemNotificationRepository`、`SystemNotificationPublicationAdapter`、`SystemNotificationPublicationBatch`、`BuildPriorityNotification` は無くした。
  - 止まった理由を読む `isAbortedByGuard` に、理由の名前を渡せるようにした。宛先が有効でなければ `recipient_not_found` になる。
  - 一覧と件数（`NotificationInbox`）と、まとめて既読（`MarkAllSystemNotificationsRead`）に、受信者に今見せてよい範囲を `visibleScopes` で渡せる。異動などで外れた範囲の通知を除き、範囲を付けていない通知は残す。省けば範囲で絞らず、基盤のAPIとMCPは省く。
- 紐付かない添付の掃除（`POST /api/system/attachments/purge-unlinked`、MCPの `attachments_purge_unlinked`、定期の起動）で、消せない添付が一つあると、後ろの添付が残り続けた誤りを直した。
  - 消せない添付を飛ばして残りを消し、終わりに失敗を返す。HTTPはこれまでと同じ503で、応答に消した数の `purged_count` と、残った添付の `failed_attachment_ids` を足した。
  - 次の掃除は、まだ試していない添付、前に試したのが古い添付の順に進む。
- 添付の記録から取り出した鍵の長さが違うとき、500の代わりに、鍵を復号できないときと同じ `attachment_key_unwrap_failed` を返す。
- 人事変更の確定（`employee:lifecycle:apply`）の権限を持つ人が、人事発令を直接確定（`POST /api/company/personnel-action-executions`）できない誤りを直した。これまでは `system:admin` を持つ人のほかは403になっていた。
  - 更新の後は、この権限を持つ人が、申請と承認を経ずに、入社から退職、訂正までの全ての種類を確定できる。自分自身への発令も含む。用意しているロールでは人事管理者に当たる。自分で作ったロールにこの権限を付けているときは、確定させてよい人かを更新の前に確かめる。
  - 承認を経る申請の決まりは変わらない。機械用の資格情報では、これまでどおり確定できない。人事管理者の代理で動くAIは、本人と同じ権限で、MCPから直接確定できるようになる。
- 役職の就任と合議体の構成員に終了日を付けた後、後任を登録し、同じ人を再任できるようにした。これまでは前任を取り消さない限り503になった。
  - 任期の重なりは、過去の版の期間も含めて確かめ、422の `invalid_organization` で断る。これまでは、取り消した任期の過去の期間と重なる記録を保存できた。前に保存した重なりは残り、その記録を終える変更や、ほかの記録の変更は妨げない。
  - 退職日の訂正で前任の任期が後任と重なる人事発令は、409の `personnel_action_invalid_transition` で断る。
  - 決裁資格を持つ人の配属の役職名を、途中の日から変えられるようにした。これまでは422になった。
- 会社の記録の開始日を訂正した後、直す前の期間が確認に残っていた誤りを直した。
  - 雇用や従業員の開始日を後ろへ、次に元の日より前へ直した後も、直した後の開始日からの就任、等級の割当、雇用、アカウントの対応を登録できる。これまでは422になった。
  - 開始日を後ろへ直した上長関係と責任の割当は、直す前の期間を循環や重なりに数えない。人事発令は、直す前の期間の任用と上長関係を復活させない。
  - 開始日を二回訂正した雇用があっても、入退社の人数を数えられる。
  - 配属や就任が後の日から始まる雇用の開始日を、その日まで後ろへ直せる。これまでは配属や就任があるだけで422になった。
  - 雇用の開始日を前へ直した後、元の日へ戻す訂正と、元の日より後ろへ直す訂正もできる。元の日へ戻す訂正は常に、元の日より後ろへ直す訂正は配属や就任があると、422になっていた。
  - ほかの記録が指す期間を無くす訂正は、422で断る。これまでは保存できた。
  - 前の版でそのような訂正を保存していると、更新の後は、会社の台帳への書き込みが全て422になる。更新の後に、`company_governance_reference_period_violations`、`company_place_reference_period_violations`、`company_grade_assignment_violations`、`company_reporting_reference_period_violations`、`company_employment_employer_reference_violations`、`company_account_employee_link_period_violations`、`company_responsibility_source_mismatches` に行が無いことを確かめる。行があれば、挙がった記録の期間か、それが指す記録の期間を、一度の変更でまとめて直す。`company_responsibility_source_mismatches` に挙がった責任の割当は、同じ内容の新しい版を保存すると直る。人か従業員の開始日を、その人の雇用より後ろへ直していたときも書き込みが断られるので、開始日を雇用の開始日まで戻す。
- 固定資産の取得価額を、記録した償却累計額に備忘価額を足した額より低く訂正する要求を、409の `fixed_asset_cost_below_depreciation` で断る。これまでは訂正でき、後の除却と売却が500になった。既にそう訂正した資産は、取得価額を訂正し直すと除却できる。
- 税の登録情報と仕入の控除の `counterparty_id` は、小文字のUUIDだけを受け付け、それ以外を400で断る。大文字のUUIDは、登録情報では500になり、仕入の控除では登録のある取引先を未登録として計算していた。
- 面談を相手の従業員の識別子で検索できるようにした。これまでは何も見つからなかった。
- 初期管理者の作成を同時に行ったとき、後の要求が、初期化の済んだ状態の代わりに `account_exists_without_bootstrap_state` を返すことがあった誤りを直した。
- 同じ要求が同時に二つ届いたとき、後の要求にも保存済みの結果を返すようにした。これまでは409や500になることがあった。409で断った書き込みと、冪等キーを持ち422か5xxで終わった書き込みを、入口が一度だけ実行し直す（`.docs/decisions/022-rerun-refused-writes-once.md`）。
- APIとMCPで受け取るUUIDを全て小文字に限り、大文字は400で断る。`scripts/web/check-code-structure.ts` が `.lowercase()` の付け忘れを検査する。
- 受け付けた値で後の処理が500になる入力を、400か409で断るようにした。
  - 帳簿の数と数えた数の差が一品目で1兆を超える棚卸の確定は409の `inventory_stocktake_difference_out_of_range`、検査の記録を付けた購買の依頼は400になる。
  - 休暇、勤務予定、出退勤の日時は、UTCで1900年1月1日以後、9999年12月31日より前に限る。事故の発見と、決議の省略への同意と異議の日時は1900年以後、応募の選考を終えた日は9989年12月31日までに限る。範囲の外の日時を既に保存した記録は読めないので、更新の前に直す。
  - 休暇、勤務予定、出退勤、施設予約の日時として読めない値、会社のAPIへの0000年の日付、小文字のUUIDでない従業員と雇用の識別子、消去の申請の保存できない `request_id` は400になる。
  - 申請の様式の `code` は、小文字の英字で始まる100字までの英数字、`_`、`-` に限る。従業員への通知は、空の本文、空白だけの題名、改行の入った題名を400で断り、アカウントを使えない宛先には404を返す。
  - 従業員の登録は、利用できない部署と見つからない上長を409、制御文字を含む氏名と従業員コード、ASCII以外を含む外部認証の主体を400で断る。メールアドレスは254文字までになり、200文字を超えても登録できる。
  - 通報の窓口の周知の記録は `search` を400で断る。これまでは常に0件を返していた。
- 正しい要求が500や403や404になっていた誤りを直した。
  - 申請者が退職したかアカウントと従業員の対応が外れた申請を、詳細で読み、却下し、判断者を付け替えられる。承認は409の `applicant_inactive` で断る。全体の申請一覧はそのような申請を含んでも表示でき、その行の `applicant_id` は `null` になる。
  - 同時に実行した人事発令と、二重に送った消去の申請は保存済みの結果を返し、申請の出し直しと取り下げは409で断る。依頼の引き継ぎを辞退した人の再送には、辞退した版を返す。
  - 決議の省略は、対象者が1000人の株主総会と、役員等が100人の取締役会でも提案できる。就任日が1900年より前の役員等も出席者と対象者にできる。
  - 題名に改行を含む協定の更新の知らせ、周知済みの規程が100件以上あるときの施行中の規程の一覧、記録が1000件以上ある通報の閲覧が動く。通報の閲覧の監査は1000件ずつの行に分けて残す。
  - 名簿にいない従業員として全て0か全てfのUUIDを送ったときは、ほかのいない従業員と同じ答えを返す。

- 互換性のない変更。人、従業員、雇用の登録、更新、取消を、組織の管理（`org:manage`）だけでは403で断る。これまでは、組織の変更（`/api/company/organization-changes`）からの登録と取消だけを断り、`/api/company/people`、`employees`、`employments` では許していた。
  - 登録と取消には `org:manage` と `employee:lifecycle:apply` の両方が要る。更新と雇用の開始日の訂正には、この両方か `employee:update` が要る。
  - `org:manage` と `employee:update` の両方を持つ人は、これまでどおり更新できるが、登録と取消はできなくなる。
  - 用意している人事管理者とシステム管理者のロールは全てでき、業務管理者のロールは更新だけできる。自分で作ったロールのうち、`org:manage` だけで従業員を登録か取消していたものには `employee:lifecycle:apply` を、更新だけしていたものには `employee:update` を足す。
  - 取り消して有効な版が残っていない人、従業員、雇用を有効に戻すことにも、登録と同じ両方が要る。これまでは `employee:update` だけでもでき、別の氏名と従業員コードを書いて登録の代わりに使えた。業務管理者のロールも戻せなくなる。一部の期間だけを取り消した記録の更新は変わらない。
  - Core の `CompanyActorValue` と `EmploymentActor` の `canUpdateWorkforce()` を `canChangeWorkforce(action)` に替えた。`action` は `create`、`update`、`delete` のどれかを渡す。
- 互換性のない変更。Core の `AccountId`、`IdentityId`、`IamRoleId`、`SystemCaseId`、`PasswordResetTokenHash` の型を、同じファイルの値のクラスに替えた。型は `AccountIdValue["value"]` で参照し、値は `new AccountIdValue({ value }).value` で作る。合わなければ例外になるので、確かめて分ける所では `AccountIdValue.isValid(value)` を使う。小文字のUUIDだけを受け付ける。APIとMCPの入力と応答は変わらない。
- 互換性のない変更。公開履歴へ接続していない従業員、所属、責務への人事発令を、422の `unconnected_employee` で断る（`.docs/decisions/021-personnel-actions-require-connected-records.md`）。移行を終えていない導入先は、更新の前に前の版で接続を済ませる。未接続の従業員は `company_employees` のうち `company_workforce_resource_bindings` に `resource_type = 'employee'` の行が無いもので、所属と責務は `company_assignment_period_bindings` と `company_responsibility_period_bindings` で確かめる。人事発令の監査の記録は `managerEmployeeCode` を持たない。
- 互換性のない変更。ファイルは目的の一つだけを公開する（`.docs/decisions/020-export-only-the-purpose.md`）。APIとMCPの入力、応答、エラーの符号、保存する記録の形は変わらない。
  - 業務の `lib` と `infrastructure/lib` をなくした。`@open-base/core/<分類>/<所有者>/lib/*` をimportしている箇所は、同じ所有者の `domain/values` のクラスのメソッドに替える。例えば `budgetMonthRules.list(year)` は `new BudgetFiscalYearValue(year).months` になる。
  - `*SnapshotSchema`、`*Snapshot`、値オブジェクトの公開の `schema` をなくした。RepositoryはEntityを返し、利用者が送った版は `entity.version`、承認に回す本文は `entity.approvalPayload` で得る。`BudgetEntity.commandOf(snapshot)` のような、保存した形を受け取る静的なメソッドは無い。
  - 最初の版は `Entity.open(...)`、次の版は `entity.change(...)` で作る。
  - SystemとCompanyの権限の定義は `system/authorization/permissions` と `company/workforce/permissions` に、パスワードのハッシュは `PasswordHashValue` に移した。
  - Repositoryは、合計や状態のように版から決まる値が食い違う保存行を、読むときに断る。業務の操作で書いた行は影響を受けない。
- 互換性のない変更。ユースケースは、SystemとCompanyのものを含めてどの公開操作も `Deps` で受け取らない。
  - 承認の要る業務の `approval` をなくし、入口が `ReadSystemApprovalEvidence` で読んだ申請と判断を `submission` で渡す。`VerifyApprovedSubmission` はなくなり、`ApprovedSubmission.verify` が理由ごとの失敗を返す。
  - `RecordObjective` は `isOrganizationActive` と `activeEmployeeIds`、`RecordRegulation` は `isRenewalOwnerActive`、`RecordRoutineDefinition` は `isOwnerActive`、`CompleteApprovedPersonnelActionRequest` は `accountId`、`BootstrapSystemRoot` は `passwordPepper` を `execute` で受け取る。`SystemPasswordHasher` はなくなった。
  - `HireEmployee` のAccount、Role、招待は `EmployeeRegistrationAdapter`、`CreatePersonnelActionRequest` の申請者と手続きは自分のAdapterが読む。`CompletePasskeyEnrollment` の監査は招待のAdapterが同じバッチで残す。
  - 会社の記録を変えるユースケース（`CreatePeople`、`UpdateEmployees`、`UpdateEmployeeName`、`ApplyOrganizationChange`、`CreateOfficerTerms` など24本）と変更のEntityを `company/change` へ移した。Repositoryは `CompanyChangeRepository` 一つになり、保存する関数を渡さない。`OpenCompanyRevisions` の `writeGuard`、`atomicStatements`、`atomicPayload` はなくした。
  - 統制の記録の `approval` は、承認の要る操作が成功したときだけ `verified` になる。後の検査で断った要求は `not_verified` で残る。
  - 直接の人事発令は、入社と承認済みの申請と同じ `PersonnelActionCompletionAdapter` で検証する。同じ冪等キーの発令が準備の途中で先に確定したときは、競合の代わりにその発令を返す。
- 互換性のない変更。使う業務の無い機能のAPI、MCP、Coreの公開部品をなくした（`.docs/decisions/019-no-one-time-migration-or-unused-foundation.md`）。表とデータは残る。
  - 旧い台帳からの一度だけの移行。`/api/company` の `assignment-resource-adoptions`、`definition-resource-adoptions`、`employee-resource-adoptions`、`employee-resource-adoption-batches`、`organization-resource-adoptions`、`responsibility-resource-adoptions`、`workforce-connection-completions`、`grade-award-archives`、`legacy-personnel-action-records` が対象。移行を終えていない導入先は、更新の前に前の版で済ませる。
  - 保全した記録の閲覧（`/api/system/preserved-records`）と権限 `system:record:read`、`system:record:export`、`system:record:preserve`。残っている保全の申請の承認は409の `completion_operation_unavailable` で断る。却下はでき、申請者は `DELETE /api/company/application-requests/:id` で取り下げられる。
  - 汎用の配送と外部との交換（`/api/system` の `deliveries`、`dead-letters`、`inbox-messages`、`integration-exchanges`）。未完了のものは更新の前に処理する。接続先の台帳 `connectors` と `batch-jobs` は残る。
- 互換性のない変更。ユースケースは、ほかの業務の照会を `Deps` で受け取らない。`RecordBudget` の `areAccountsActive`、`RecordInvoice` の `isCustomerActive` や `order` のように、確かめた答えを必須の項目として `execute` に渡す。APIとMCPの入力と応答は変わらない。
- 互換性のない変更。自分の業務の中だけで使う部品を `interface` から外した。税額の計算（`CalculateInvoiceTax` など）、`StoreEncryptedAttachment`、人事の確認（`AuthorizePersonnelActionRequest` など）は `infrastructure/adapters` の `Adapter` で終わる名前になる。`system-context`、`attachment-content-scanner`、`system-workflow-writer`、`privacy-record-owners` は `interface/ports` から `lib` へ移した。`OpenAudited` と `OpenAuthorized` で始まるクラスはなくした。
- 互換性のない変更。Core の業務のフォルダを種類までにし、話題ごとのフォルダをなくした。`accounting/tax/lib/consumption-tax/tax-rate.rule` は `accounting/tax/lib/tax-rate.rule`、`system/attachment/application/attachments/*` は `system/attachment/application/*` のように、間の一段を外した経路で読み込む。表の定義は、所有者のファイルが一つなら `database/schema/<分類>/<所有者>` になる（`.docs/decisions/018-flat-folders-and-no-unused-code.md`）。
- 互換性のない変更。どこからも呼ばれない処理を Core とAPIの部品からなくした。旧いセッション、端末とブラウザのサインインのコード、TOTP、自前のOIDCの発行、MCPの許可、招待、操作の受領記録、記録を新しく保全する処理と撤去・凍結が対象で、表とデータは変えない。使えるAPIとMCPは変わらない。
- 互換性のない変更。値オブジェクトの引数の型の別名（`WhistleblowingExclusion` など）と、クラスの `schema` の公開をやめた。HTTPとMCPの入力の形は `apps/web/src/api/http/<分類>`、保存の形は各 Repository が持つ。受け付ける入力と保存の内容は変わらない。
- 従業員の登録（`HireEmployee`）、人事変更の申請（`CreatePersonnelActionRequest`）、組織と人事の照会、パスキーの登録、未接続の添付の削除を、HTTPの部品から Core へ移した。Core だけを使う導入先からも同じ処理を呼べる。URLと入力は変わらない。
- APIが500で終わるときの記録に、元の原因を残すようにした。これまでは `failed to list delegations` のような説明だけが残っていた。
- 互換性のない変更。CLIを、サインイン（`login`、`whoami`、`step-up`）、初期化（`bootstrap`）、アカウント（`accounts`）、従業員（`employees` の `search`、`show`、`register`、`update`、`state`、`timeline`）だけに絞った。ほかのコマンドは全てなくした。業務の操作はAPIかMCPを使う。APIとMCPは変わらない（`.docs/decisions/017-cli-manages-accounts-and-employees.md`）。
- 在庫、社用車、安全運転、安全衛生の委員会、労働災害、健康の記録に、APIとMCPの入口を付けた。機能のキーは `inventory`、`vehicle`、`driving`、`committee`、`accident`、`health` で、`ENABLED_OPT_IN_APPS` に足すと使える。`0072_business_entry_permissions.sql` が `company:root` に権限を付ける。酒気帯びの確認は、選任中の安全運転管理者と新しい権限 `driving:read:all` を持つ人のほかには本人の分だけを返す。健康の記録の読み書きと担当者の指定は人の本人に限り、MCPには指定の参照だけを出す。担当者を指定するには `HEALTH_DESIGNATION_APPROVAL_PROCEDURE` を設定する。
- 互換性のない変更。Core の `RecordInventoryItem` は `isProductRevisionRegistered`、`RecordInventoryMovement` は `isPurchaseReceived` と `isOrderConfirmed` を `Deps` に受け取り、参照先が無いか使えなければ409で断る。棚卸は数えている途中の版を先に残さないと確定できず、最初の版での確定は `inventory_stocktake_first_revision_invalid`（409）で断る。在庫の問い合わせの入力の形は Core から外した。
- 互換性のない変更。Company の失敗の符号も一つの型だけで返すようにした。保存した人事の履歴どうしが食い違うときの `lifecycle_projection_mismatch` は、400や409の代わりに503で返す。人事発令の入力が不正なときの400は `personnel_action_invalid`、版の値が不正なときの400は `personnel_action_invalid_revision`、冪等キーが無いときの400は `idempotency_key_required` になる。`personnel_action_invalid_transition` は今の人事や組織の状態と両立しないときの409だけに使い、指揮命令の循環と雇用期間の外の上長関係も400の代わりに409で返す。訂正対象の発令が無いときは409の `personnel_action_unavailable`、申請の対象の従業員が無いときは409の `employee_unavailable`、責務定義の有効期間の外のときは409の `responsibility_definition_unavailable`、組織コードが使用中のときは409の `organization_code_in_use` を返す。承認の確定で人事の情報を利用できないときは、500の代わりに503を返す。使われていない `LIFECYCLE_ERROR_CODES` と `lifecycleErrorCodeSchema` を削除した。
- 互換性のない変更。失敗の符号を一つの型だけで返すようにした。操作の対象が無いときは404で `asset_not_found` のように `_not_found` で終わる符号を返し、参照先が無いか使えないときは409で `asset_unavailable` のように `_unavailable` で終わる符号を返す。これまで404にも `_unavailable` を使っていた備品、予約、車両、ライセンス、固定資産、記事、アンケート、面談、育成、表彰、目標、計画、予算、営業目標、商品、在庫、顧客案件の符号が変わる。在庫の品目と置き場、採用の引き継ぎ先、定型業務の差し替え先が無いときの409は `_unavailable` で終わる。コレクションが無いときの404は、空の説明の代わりに `app_not_found` を返す。その閲覧の監査を用意できないときは、404の代わりに503の `app_audit_unavailable` を返す。評価の承認の対象が変わっていたときの409は `decision_target_changed`、人事発令の版の値が不正なときの400は `personnel_action_invalid_revision`、従業員の登録で役割が無いときの400は `role_unavailable` になる。専用の入口がある申請を汎用の入口から出したときは、422の代わりに409を返す。
- 互換性のない変更。Core の System と Company で、別の層のクラスに `Open` で始まる名前を付け直していた公開ファイルをなくし、本体のクラスを `interface` に置いた。`OpenSystemWorkflow` は `SystemWorkflow`、`OpenSystemProposals` は `SystemProposals`、`OpenAuditWriter` は `SystemAuditWriter`、`OpenCompanyEmployeeDirectory` は `CompanyEmployeeDirectory`、`OpenAuthorizedExecution` は `ExecuteAuthorizedCase` になる。Repository の全体を見せていたものは `ReadSystemProcedure`、`ReadSystemRoles`、`ReadSystemPrincipal`、`ReadAttachment` のように用途ごとのクラスに分けた。
- 互換性のない変更。全ての業務は、参照先を保存の前に確かめ、`reference_unavailable` の代わりに理由ごとの符号を409で返す（受注の `order_allocated`、見積の `quotation_expired`、請求の `invoice_customer_outdated` など）。Core の Repository の `save` は、他の業務の文を受け取らない。文を返していた `Require` で始まる照会は、真偽を返す `Is`、`Are`、`Has` で始まる照会に置き換えた。上の業務に使われているかは、`isReferenced` のような必須の項目で `execute` に渡す（`.docs/decisions/016-check-with-if-before-save.md`）。
- 互換性のない変更。業務のcontextは、登録した順番で下に並ぶ業務の公開操作を直接importする（`packages/core/src/contexts/README.md`）。業務の `interface/ports` と、それを実装していた合成の部品をなくした。日時、主体、設定、承認の手続きは `Deps` ではなく `execute` で渡す。参照先を読む権限が無い人の再送と、参照先を変えない更新も403になる。
- 互換性のない変更。Core の照会、公開操作、Adapter の `execute` は、並べた引数をやめて `props` 一つで受け取る。`execute(id, revision)` は `execute({ id, revision })` になる。`RecordOrder` は見積と案件の確認を `interface/ports/order-references` の `OrderReferences` で受け取り、`RecordPurchase` は `accountId`、`at`、`procedure` を `execute` で受け取る。両方の `onApproved` をなくした。入口の入力の形（`<分類>/<業務>/interface/*-input` など）は Core から外し、どこからも使われていない型の公開もやめた。
- 互換性のない変更。危険度が低い業務の記録（予約、備品、契約の席、商品、商談、営業活動、営業目標、会社目標、告知、面談、称賛、技能、アンケート、案件、工数、工程、作業報告、業務の実行履歴）は、保存、閲覧、削除の監査を残さなくなった。予約、目標、営業目標、工数、作業報告、実行履歴、作業の依頼は、見られる人で書き込みの権限があれば本人でなくても消せる。締めた案件の工程と作業報告も消せる。作業の依頼の削除は再認証を求めず、CLI の `tasks delete` の `--step-up` と MCP の `tasks_delete` の `step_up_token` をなくした。
- 互換性のない変更。Core の受注は、確定、取消、再送の判定を `OrderEntity` に、承認済みの見積との照合を `ApprovedQuotationValue` に、承認の手続きを `ApprovalProcedureValue` にまとめた。`OrderCommand` と `domain/services/approval.service` をなくした。
- 互換性のない変更。発令の行、従業員の改訂番号、在籍状態の期間の表の定義を、Core の `database/schema/company/personnel` から `database/schema/company/employment` へ移した。表とデータは変わらず、migration は無い。`PersonnelActionKind` は `company/employment/lib/personnel-action-kind` から読み込む。従業員の投影 `OpenCompanyWorkforceResourceProjection` は Account との対応と表示名を書かなくなった。人か Account との対応を含む変更では `OpenCompanyAccountResourceProjection` の文を後ろに並べる。使われていなかった `InitialEmploymentActionAdapter` をなくした。
- 互換性のない変更。Core のユースケース、ドメイン、Repository と公開操作は、失敗を文字列ではなく `@open-base/core/lib/errors` の派生で返す。識別子は `code` に入る。回数の上限のための `TooManyRequestsError` を加えた。HTTP の状態番号と `error` の文字列は変えず、応答に `code` を加えた。
- 互換性のない変更。Core の公開経路を一つのファイルに一つの処理へ分けた。`createContext`、`withRevisionAccess`、`WriteEffect` は `lib/database` の同名のファイル、`omitKeys`、`sameJson`、`parentMapHasCycle`、`calendarDate`、`escapeHtml` は `lib/utils`、`RevisionAccess` は `lib/d1/revision-access`、封筒の記録の操作は `lib/crypto` の `seal-record` と `open-record` に移した。半開区間の関数は `lib/half-open-period` の `HalfOpenPeriod` にまとめた。
- 5xx で終わる API の失敗を、例外の名前、識別子、原因、呼び出しの行とともに必ず記録し、応答に `request_id` を入れるようにした。`SENTRY_DSN` を設定すると、本文と要求の内容を除いて Sentry へも送る。
- 記録の `id` と `Idempotency-Key` に大文字の UUID を渡すと、保存時の失敗ではなく 400 で断るようにした。Core の `lib/validation/uuid.schema` をなくした。入力の検査には zod の `z.uuid().lowercase()` を使う。
- 互換性のない変更。Core の Application と Infrastructure は `@open-base/core/lib/database/execution-context` の `Context` を受け取る。Repository は `new Repository(c)`、追加の依存があるユースケースは `new UseCase(c, deps).execute(props)` で呼び出す。台帳の読み書きは `RevisionStore` に集約した。認可後に `withRevisionAccess(c, actor)` が返す実行環境を渡し、`c.var.revisions` を使う。
- 社外の人物に、社内の人のメールアドレスを外部リンクとして持たせないようにした。人物の保存と登録は、新しく持たせる種類 `email` の外部リンクが、会社営業日に在籍する従業員（休職を含む）か、閉じていないアカウントの取り消していない本人確認の連絡先のものなら `person_internal_email`（409）で拒否し、何も書かない。同じ条件を保存と同じバッチでも確かめる。前の版が持つメールアドレスは確かめ直さない。公開の条件として、Companyの `company/workforce/interface/queries/employee-holds-email-sql` とSystemの `system/identity/interface/queries/account-holds-email-sql` を足した。破壊的な変更で、`savePerson` と `registerPerson` の `Context` は `staff`（`InternalEmailCheck`）を求める（`.docs/decisions/011-external-links.md`）。
- 同じ冪等キーの再送で前の結果を返す前に、呼んだ人が今もその記録を読めるかを確かめ直すようにした。評価のシートの作成、変更、提出、判断、取消の再送は、閲覧の権限、在籍、判断の資格、委任を失った人には `404 sheet_not_found` で答え、中身を返さない（`ReviewAccessAdapter.revealReplay`）。問い合わせの消去の再送と消去済みの答えも、引き上げた事案を読めなくなった人には `inquiry_not_found` で答える。破壊的な変更で、`ReviewSheetRepository.save` は再送の前に確かめる `reveal` を五つ目の引数に受け取る。
- 業務の定義を別の定義に置き換えられるようにした（`.docs/decisions/012-work-records-are-correctable.md`）。APIは `POST /api/work/routines/definitions/:slug/replacement`（`expected_revision`、`target_slug`、`target_expected_revision`）、CLIは `base routine definitions replace`、MCPは `routine_replace_definition`。元の定義の実行履歴を全て移す先の定義の最新の版へ移し、元の定義を全ての版ごと消し、移した件数と移す先を監査イベント `work_execution.definition_replaced` に残す。両方の最新の版と実行履歴の件数を同じバッチで確かめ、同じ定義どうし（`work_execution_replace_same_definition`）、移す先が無い（`work_execution_replace_target_not_found`）、利用停止（`work_execution_replace_target_retired`）は断る。各実行が報告した定義の識別名と版は実行の記録に残り、同じ実行の再送は報告した版を返す。権限は `routine:manage`、危険度は低。`0071_routine_definition_replace.sql` が実行の書き換えを、利用中の別の定義の最新の版へ付け替えることだけに限って受け付ける。

- 版を追記する台帳に、記録ごとの最新の版を一行で持つ表（`<名前>_heads`）を置けるようにした（`.docs/decisions/014-catalog-heads.md`）。最新の版は版の最大を求めずに、記録の識別子と版の結合で読む。表はtriggerだけが書き、版を足すと最新の版の次だけを受け付けて一つ進め、記録を消すと消す。最新の版は戻らない。`lib/d1` に、表の定義を作る `catalogHeadTable` と、最新の版である条件を返す `isLatestCatalogRevision` を足し、`CatalogStorage` に任意の `head` を足した。`readCatalogRevisions`、`loadCatalogRevision`（`head` を渡したとき）、`deleteCatalogRecord` は、`head` を持つ台帳では最新の版の表を使い、持たない台帳では版の最大のまま動く。最初に社外の組織と人物に当てた。`0070_catalog_heads.sql` が `organization_heads` と `person_heads` を作って既にある版の最大で埋め、一致を確かめてから、版の連番と外部リンクの写しのtriggerを最新の版の表を使うものに替える。一致しなければ移行を止める。応答の形と失敗の符号は変えない。
- 互換を持たない変更。危険度が低の記録の緩め（`.docs/decisions/013-low-value-records-are-loose.md`）を、1対1の面談、記名アンケート、クライアント案件と工数に当て、予算、在庫、知識管理、作業の依頼には一部だけ当てた。面談とアンケートの危険度を中から低に下げた。面談、アンケート、回答、案件、工数、資料、予算の下書き、置き場、品目の `reason` は省ける。予算の確定と補正の下書き、決定の記録、入出庫と棚卸、作業の依頼の各版は理由を必須のまま残す。APIは `DELETE /api/talent/meetings/:meeting`、`DELETE /api/talent/surveys/:survey`、`DELETE /api/talent/responses/:response`、`DELETE /api/knowledge/documents/:document`、`DELETE /api/work/projects/:record`（`kind` に `project` か `effort`）、`DELETE /api/accounting/budgets/:budget`、`DELETE /api/work/tasks/:task`（再認証が要る）を足した。どれも `expected_revision` に読んだ最新の版を渡し、応答は `{ id, deleted_revisions }` で、成功した後の再送は404を返す。CLIは `base meeting delete`、`base survey delete`、`base survey-response delete`、`base document delete`、`base project delete`、`base budget delete`、`base tasks delete`、MCPは `meeting_delete`、`survey_delete`、`survey_response_delete`、`document_delete`、`project_delete`、`budget_delete`、`tasks_delete`。権限は今の書き込みの権限を使う。面談とアンケートは作成者、回答は回答した本人、資料は作成者、工数は記録した本人だけが消せ、他の人の記録は404を返す。アンケートは回答ごと消す。工数、工程、作業報告が指す案件は `client_project_referenced`、他の資料が出典に挙げる資料は `article_referenced`、決定の記録は `decision_article_retained`、確定の版がある予算は `budget_confirmed_retained`、入出庫か棚卸が指す置き場と品目は `inventory_location_referenced`、`inventory_item_referenced`、成果を承認した依頼は `work_item_approved` で断る。撤回した資料は、決定の記録でなければ下書きを足して戻せる。決定の記録は種類を変えられない。消したことは同じバッチで監査イベント（`<対象>.record.deleted`、依頼は `system.work.delete`）に残す。置き場と品目の削除は業務の処理だけで、HTTP、CLI、MCPの入口はまだ無い。`0068_talent_work_records_loose.sql` は、面談、アンケート、回答の削除のtriggerを外し、資料、予算、依頼の削除のtriggerを決定の記録、確定の版、承認の版が残るときだけ拒否するものに替え、予算の確定と補正の理由を求めるtriggerを足し、案件、置き場、品目の版の表を作り直して理由を省けるようにし、指されている記録の削除を拒否する。版の更新は引き続き拒否する。`deleteCatalogRecord` は版を消した後に同じバッチで流す文（`trailing`）を受け、案件の記録の表の行を消すのに使う。工程と作業報告は案件の参照を確かめる `interface/queries/require-project-unreferenced` を公開する。
- 互換を持たない変更。危険度が低の記録の訂正と削除を、施設予約、備品と施設、ソフトウェアの契約と割当、社用車、商品・サービスに広げた（`.docs/decisions/013-low-value-records-are-loose.md`）。予約、備品と施設、契約、割当、社用車、商品・サービスの `reason` は省ける（社用車は二つ目からの版も `null` にでき、最初の版にも書ける）。予約の `expected_revision` は0と1に限らず、予約した本人は始まった後も施設、時刻、取消と予約のし直しを版で直せる。新しい予約は未来に始め、重なりは同じ施設の他の予約の最新の版と比べて確かめる。APIは `DELETE /api/asset/bookings/:booking`、`DELETE /api/asset/equipment/:equipment`、`DELETE /api/asset/licenses/:license`、`DELETE /api/asset/licenses/assignments/:assignment`、`DELETE /api/catalog/offerings/:offering`（どれも `expected_revision` に読んだ最新の版）を足した。応答は `{ id, deleted_revisions }` で、成功した後の再送は404を返す。CLIは `base booking delete`、`base equipment delete`、`base offering delete`、`base license delete`、`base license assignment delete`、MCPは `booking_delete`、`equipment_delete`、`offering_delete`、`license_delete`、`license_assignment_delete`。権限は今の書き込みの権限（`booking:write`、`equipment:write`、`license:write`、`offering:write`）を使う。予約は予約した本人だけが消せる。予約のどれかの版が指す施設は `asset_referenced`、割当のどれかの版が指す契約は `license_referenced`、在庫の品目、見積、受注、案件のどれかの版が指す商品・サービスは `offering_referenced`、酒気帯びの確認か運転の日誌のどれかの版が指す社用車は `vehicle_referenced` で断る。社用車の削除は `deleteVehicle`（`@open-base/core/asset/vehicle/application/delete-vehicle`）までで、HTTP、CLI、MCPの入口はまだ無い。施設予約は `interface/queries/require-facility-unreferenced` を、在庫、見積、受注、案件は `interface/queries/require-offering-unreferenced` を、安全運転管理者の業務は `interface/queries/require-vehicle-unreferenced` を公開し、`requireUnbookedFacility` は最新の版が予約中の予約だけを数える。`0067_asset_offering_records_loose.sql` は、予約、備品、割当、商品・サービスの削除のtriggerを外し、契約の削除のtriggerを割当が残るときだけ拒否するものに替え、予約の重なりのtriggerを最新の版で比べるものに替え、`vehicle_revisions` を作り直して理由の制約を外す。版の更新は引き続き拒否する。運転の記録の統制は変えない。
- 互換を持たない変更。危険度が低の記録は、理由を省いて直せ、全ての版ごと消せるようにした（`.docs/decisions/013-low-value-records-are-loose.md`）。厳しい統制は、法令の記録、会計とお金、契約、承認、証拠、個人データの権利への対応に限る。最初に社内告知、会社目標と指標、ピアボーナス、スキル・資格・研修に当てた。告知、目標、指標、実績値、称賛、育成の記録と、未確認の人への通知の `reason` は省ける。APIは `DELETE /api/knowledge/announcements/:announcement`、`DELETE /api/goal/objectives/:objective`、`DELETE /api/goal/objectives/indicators/:indicator`、`DELETE /api/goal/objectives/measurements/:measurement`、`DELETE /api/talent/recognition/:recognition`、`DELETE /api/talent/development/:development`（どれも `expected_revision` に読んだ最新の版）を足した。応答は `{ id, deleted_revisions }` で、成功した後の再送は404を返す。CLIは `base announcement delete`、`base objective delete`、`base objective indicator delete`、`base objective measurement delete`、`base recognition delete`、`base development delete`、MCPは `announcement_delete`、`objective_delete`、`objective_indicator_delete`、`objective_measurement_delete`、`recognition_delete`、`development_delete`。`base announcement remind` の `--reason` は省ける。権限は今の書き込みの権限（`announcement:write`、`objective:write`、`objective:record`、`recognition:write`、`development:write`）を使う。告知は確認と通知の記録ごと消す。目標は、最新の版で上位に置く目標、指標、実績値、案件と営業目標のどれかの版からの参照が残る間は `objective_referenced`、指標は実績値が残る間は `objective_indicator_referenced` で断る。称賛は贈った本人、育成の記録は本人だけが消せる。消したことは同じバッチで監査イベント（`<対象>.record.deleted`）に残す。`0066_low_value_records_loose.sql` は、告知と確認と通知の記録、実績値、称賛、育成の記録の削除のtriggerを外し、目標と指標の削除のtriggerを参照が残るときだけ拒否するものに替え、`announcement_reminders` を作り直して `reason` を省けるようにする。版の更新は引き続き拒否する。共通の削除の処理 `deleteCatalogRecord`（`@open-base/core/lib/d1/delete-catalog-record`）と命令の形 `catalogDeletionCommandSchema`（`@open-base/core/lib/validation/catalog-deletion.schema`）を足し、工程と作業報告の削除もこれを使う。案件と営業目標は、目標の参照を確かめる `interface/queries/require-objective-unreferenced` を公開する。
- 互換を持たない変更。営業活動、商談、営業目標と確度と見込みの写し、社外の人物と組織と部署と所属とそれぞれのメモと役割、連絡先、取引先にも、理由を省いて直せ、全ての版ごと消せる扱いを当てた（`.docs/decisions/013-low-value-records-are-loose.md`）。これらの保存の `reason` は省ける（失注の `loss_reason` は引き続き要る）。社外の人物、組織、所属の危険度を中から低に下げた。APIは `DELETE /api/commerce/activities/:activity`、`DELETE /api/commerce/opportunities/:opportunity`、`DELETE /api/commerce/targets/:target`、`DELETE /api/commerce/targets/probabilities/:probability`、`DELETE /api/commerce/targets/snapshots/:snapshot`、`DELETE /api/external/people/:person`、`DELETE /api/external/people/:person/notes/:note`、`DELETE /api/external/organizations/:organization`、`DELETE /api/external/organizations/:organization/departments/:department`、`DELETE /api/external/organizations/:organization/notes/:note`、`DELETE /api/external/affiliations/:affiliation`、`DELETE /api/external/affiliations/:affiliation/roles/:role`、`DELETE /api/external/affiliations/:affiliation/notes/:note`、`DELETE /api/external/contacts/:contact`、`DELETE /api/external/counterparties/:counterparty`（どれも `expected_revision` に読んだ最新の版）を足した。CLIは `base activity delete`、`base opportunity delete`、`base counterparty delete`、`base target delete`、`base target probability delete`、`base target snapshot delete`、`base person delete`、`base person delete-note`、`base organization delete`、`base organization delete-department`、`base organization delete-note`、`base affiliation delete`、`base affiliation delete-role`、`base affiliation delete-note`、`base contact delete`、MCPは `activity_delete`、`opportunity_delete`、`counterparty_delete`、`target_delete`、`target_probability_delete`、`target_snapshot_delete`、`external_person_delete`、`external_person_note_delete`、`external_organization_delete`、`external_organization_department_delete`、`external_organization_note_delete`、`external_affiliation_delete`、`external_affiliation_role_delete`、`external_affiliation_note_delete`、`external_contact_delete`。権限は今の書き込みの権限を使う。参照が残る記録は `<対象>_referenced`（部署は `department_referenced`）で断る。人物と組織は、メモ、部署、所属、連絡先、取引先、問い合わせ、個人データの請求、株主のどれかの版が指す間、商談は活動、見積、受注、見込みの写しが指す間、取引先は商談、見積、受注、契約、購買、請求と入金、経費、仕訳、消費税の区分、案件、ライセンス、拡張の記録、問い合わせが指す間、連絡先は請求書と問い合わせが指す間、確度は写しが使った間は消さない。宣伝のメールの同意か拒否を記録した連絡先は `contact_consent_retained` で消さず、取消で残す。目標は写しごと消し、目標と写しは管理できる人だけが消せる。人物と組織を消すと外部リンクの写しと登録の受付も消え、同じ冪等キーの登録は新しい記録を作る。連絡先と取引先の危険度は中のままで、削除も中で宣言する。`0069_loosen_commerce_external_records.sql`が、これらの表の削除のtriggerを外すか参照が残るときだけ拒否するものに替え、社外の人物、組織、部署、メモ、所属、役割、連絡先の表を作り直して `reason` を省けるようにする。版の更新は引き続き拒否する。`deleteCatalogRecord` が返す `deleted_revisions` は、triggerが一緒に消した行を含めず、消した版の数だけを数える。
- 互換を持たない変更。工程と節目、作業報告、業務の定義と実行履歴を、改善のための記録として消せるようにした（`.docs/decisions/012-work-records-are-correctable.md`）。これまではデータベースが削除を拒否し、取消の版を足すしかなかった。APIは `DELETE /api/work/plans/phases/:phase` と `DELETE /api/work/plans/reports/:report`（`expected_revision` に読んだ最新の版）、`DELETE /api/work/routines/runs/:run`（`reporter_account_id`）を足し、`DELETE /api/work/routines/definitions/:slug` は `with_runs=true` で実行履歴ごと消し、応答に `deleted_runs` を足した。CLIは `base plan phase delete`、`base plan report delete`、`base routine runs delete`、`base routine definitions delete --with-runs true`、MCPは `plan_phase_delete`、`plan_report_delete`、`routine_delete_run` と `routine_delete_definition` の `with_runs`。工程の削除は `plan:write`、作業報告の削除は `plan:report` を持つ報告した本人、業務の定義と実行履歴の削除は `routine:manage` に限る。工程と作業報告は予定か進行中の案件に限る。子の工程（取り消したものも含む）、最新の版で前に置く工程、最新の版で指す作業報告が残る工程は消さず、`plan_phase_has_children`、`plan_phase_has_dependents`、`plan_phase_has_reports` を返す。訂正の実行に参照される実行は `work_execution_run_has_corrections` で断る。消したことは同じバッチで監査イベント（`plan_phase.record.deleted`、`plan_report.record.deleted`、`work_execution.definition_deleted`、`work_execution.run_deleted`）に残し、読んだ最新の版を同じバッチで確かめる。作業報告は訂正で同じ案件の、本人が今担当する有効な工程へ移せるようにした。`0065_work_records_correctable.sql` は工程の削除のtriggerを参照が残るときだけ拒否するものに替え、作業報告と実行履歴の削除のtriggerを外し、作業報告の工程を固定するtriggerを外して、工程が変わる版に担当と重複の確かめを掛ける。版の更新は引き続き拒否する。`CatalogStorageContext` の `audit` は省略できる操作の名前を受ける。クライアント案件と工数、引き継ぎと承認の項目は追記だけのまま。
- 互換を持たない変更。古い鍵で暗号化した通報の中身と健康の記録の版を今の鍵で暗号化し直し、古い鍵の識別子を一覧から外せるようにした。公開操作は `openWhistleblowingContentReseal` と `openHealthRecordReseal` で、`reseal` が古い鍵の識別子を使う行を表の順に一度に50行まで暗号化し直し、`count` が鍵の識別子を使う行を表ごとに数える。行ごとに古い封筒と新しい封筒をどちらも開いて同じ値であることを確かめ、確かめられなければ何も書かない。呼び直すと残りの行だけを進め、残りが無ければ何も書かない。暗号化し直したことは通報の監査（運用する人の `operator` の行）と健康の閲覧の記録に、`resealed` の操作として元と今の鍵の識別子と行の数だけで残す。`0064_sealed_content_reseal.sql` は封筒を持つ表の更新のtriggerを、封筒だけを鍵の識別子が大きい封筒へ替える更新に限って許すものに替え、ほかの列、平文の項目、識別子を下げる更新は拒否する。通報の監査と健康の閲覧の記録の表は、操作の種類と鍵の識別子と行の数の列を足して作り直し、既存の行を引き継ぐ。共通の部品は `lib/crypto/json-sealer` の `resealEnvelope` と `lib/d1/reseal-sealed-rows`。HTTP、CLI、MCPの入口は持たない。
- 互換を持たない変更。通報と相談の窓口の通報の中身、通報者が足した情報、担当者の版の理由、記録の本文、除外の理由と、健康の記録の版の理由、異常の所見の有無、医師の意見、就業上の措置を、行ごとにWebCryptoのAES-GCMで暗号化した封筒としてD1に持つようにした。封筒は値ごとに96ビットの乱数のnonceと鍵の識別子を持ち、関連データで表、行の識別子、版に結び付くので、別の行へ写すと開けない。暗号化の部品は `lib/crypto/json-sealer` に置き、各contextの接続点（`whistleblowing-content-sealer`、`health-record-sealer`）へ合成側が配備の鍵を渡す。鍵は用途ごとに `WHISTLEBLOWING_CONTENT_KEYS` と `HEALTH_RECORD_KEYS` で、`ATTACHMENT_KEKS` と同じく `{"1": "<base64 32 bytes>"}` の形で最大の識別子の鍵で書き、古い識別子の鍵でも読む。`pnpm --dir apps/web run setup:dev-vars` は手元の `.env` に二つの鍵を足す。鍵が無いか違えば書き込みを断り、読み取りは平文を返さずに失敗する（通報の窓口は503の `whistleblowing_content_unavailable`）。平文で残すのは絞り込み、集計、制約、triggerが使う項目だけで、平文の中身と封筒の外の値はtriggerが拒否する。再送を見分ける中身のハッシュには冪等キーを混ぜた。`0062_sealed_record_content.sql` は対象の表を消して作り直し、既存の行を引き継がない。
- 社外の組織と人物に外部リンク（`links`、別のシステムで同じ記録を指す種類と ID の組）を加えた。種類は小文字の英字、数字、ハイフンの自由な文字列で、種類 `email` の ID だけを小文字にそろえる。一つの外部リンクは最新の版がそれを持つ一つの組織（人物）にだけ属し、別の記録が持つ外部リンクは `organization_link_taken`・`person_link_taken` で拒否する。外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びですべて外す。人物には別名（`aliases`）も加え、省いた版は前の版の別名を引き継ぐ。一覧は `link_kind` と `link_id` で、最新の版がその外部リンクを持つ記録を引ける。外部リンクで探し、無ければ作る登録 `POST /external/organizations/registrations` と `POST /external/people/registrations`（CLIの `register`、MCPの `external_organization_register`・`external_person_register`）を加えた。見つけた一つの記録には足りない外部リンクと、渡した名前を含む別名だけを足し、足すものが無ければ版を足さない。別々の記録が見つかれば何も書かず、`organization_ambiguous`・`person_ambiguous` とその識別子を返す。名前やメールアドレスの似方では照合せず、記録を統合しない（`.docs/decisions/011-external-links.md`）。同じ冪等キーの再送は登録の受付から同じ結果を返す。権限は今の `organization:write`・`person:write` を使う。`0063_external_links.sql` で `organization_links`・`person_links`・`organization_registration_receipts`・`person_registration_receipts` と、外部リンクの形、一意、最新の版との一致を守るtriggerを足した。
- 互換を持たない変更。通報と相談の窓口の通報の中身、通報者が足した情報、担当者の版の理由、記録の本文、除外の理由と、健康の記録の版の理由、異常の所見の有無、医師の意見、就業上の措置を、行ごとにWebCryptoのAES-GCMで暗号化した封筒としてD1に持つようにした。封筒は値ごとに96ビットの乱数のnonceと鍵の識別子を持ち、関連データで表、行の識別子、版に結び付くので、別の行へ写すと開けない。暗号化の部品は `lib/crypto/json-sealer` に置き、各contextの接続点（`whistleblowing-content-sealer`、`health-record-sealer`）へ合成側が配備の鍵を渡す。鍵は用途ごとに `WHISTLEBLOWING_CONTENT_KEYS` と `HEALTH_RECORD_KEYS` で、`ATTACHMENT_KEKS` と同じく `{"1": "<base64 32 bytes>"}` の形で最大の識別子の鍵で書き、古い識別子の鍵でも読む。`pnpm --dir apps/web run setup:dev-vars` は手元の `.env` に二つの鍵を足す。鍵が無いか違えば書き込みを断り、読み取りは平文を返さずに失敗する（通報の窓口は503の `whistleblowing_content_unavailable`）。平文で残すのは絞り込み、集計、制約、triggerが使う項目だけで、平文の中身と封筒の外の値はtriggerが拒否する。再送を見分ける中身のハッシュには冪等キーを混ぜた。`0062_sealed_record_content.sql` は対象の表を消して作り直し、既存の行を引き継がない。古い鍵で暗号化した行を暗号化し直す手順はまだ無い。
- 社用車の台帳として `asset/vehicle` を、安全運転管理者の業務の記録として `safety/driving` を加えた。社用車は登録番号、種類、乗車定員、使用の本拠、所有かリースかと契約の参照、自動車検査証と保険の満了の日を版で持ち、手放していない車両どうしで登録番号を重ねない。安全運転管理者と副安全運転管理者の選任と届出、アルコール検知器と点検、運転の前と後の酒気帯びの有無の確認（1年保存、道路交通法施行規則9条の10第6号、第7号）、運転の日誌（同第8号）を版で記録する。検知器の結果は表示のまま持ち、運転してよいか、管理者の要件、選任が要る台数（施行規則9条の8の規則の版として持つ）は判定しない。HTTP、CLI、MCPの入口はまだ合成していない。
- 労働安全衛生の記録として `safety/health`、`safety/committee`、`safety/accident` を加えた。健康診断、面接指導、ストレスチェックの実施と同意を得た結果、健康の情報の担当者の指定、閲覧の記録、保存期間を過ぎた記録の消去、衛生委員会と安全委員会の構成と議事、労働災害と労働者死傷病報告の提出を記録する。医学的な判断と就業の判定はしない。健康の記録は受諾した指定を持つ人の本人だけが扱い、権限やロールだけでは読めず、AIからは扱えない。HTTP、CLI、MCPの入口はまだ合成していない。
- 固定資産の少額の資産、一括償却資産、中小企業者等の特例の規則の版を条文で確かめ直した。2022年4月1日以後の取得で貸付け（主要な事業として行われるものを除く。）の用に供した資産を、資産の内容の `non_core_lending` で示すと、少額の資産、一括償却資産、特例のどれにもせず `fixed_asset_lending_excluded` で拒否する（法人税法施行令133条、133条の2、令和4年政令137号附則9条、租税特別措置法施行令39条の28第2項）。少額の資産の版を2022年4月1日で分け、特例の版も2022年4月1日で分けて、除外の適用の始まりを附則で確かめていない2022年4月1日からの特例の版の `confirmed` を false にした。2026年4月1日からの特例の版は令和8年法律12号附則65条で確かめた。1年未満の事業年度の率の端数の切上げは省令に定めが無いので要確認のまま残した。`non_core_lending` は持つときだけ申請の本文に載せ、以前の版の資産と申請はそのまま使える。
- 添付の内容の検査（マルウェアの検査）の接続点を加えた。配備がcompositionで `AttachmentContentScanner` を要求ごとの変数 `attachmentScanner` に渡し、状態（pending、clean、infected、failed、unscanned）を `system_attachment_scans` に添付ごとに持つ。取り出し、証拠としての紐付けは clean か unscanned の添付だけに許し、紐付けは `0059_attachment_scans.sql` のtriggerも拒否する。検査器の無い配備は `ATTACHMENT_SCAN_NOT_CONFIGURED=true` で検査を構成しないことを明示し、預かった添付を unscanned として扱う。明示が無く検査器も無ければ添付は pending のまま取り出せない。検査し直す `ScanAttachment` を加え、保管の結果に `scan`、添付の預かりの応答に `scan_status`、証拠の照合の結果に `scans` を返す。検査器は同梱せず、試験用の決めた結果を返す検査器だけを持つ。破壊的な変更で、移行より前に預かった添付は unscanned になり、検査器も明示の設定も無い配備では新しい添付を取り出せず紐付けられない。
- 会議体に監査役会（`audit_board`）を加えた（会社法390条、393条、394条）。出席者として任期を指すのは監査役だけで、報告のために出席した取締役、会計参与、会計監査人は台帳の外の出席者として名前と立場を残す。議事録は出席した監査役の全員の検証できた署名がそろうまで確定せず、作成した取締役を持たない。備置きの最後の日は監査役会の日から10年本店に示す。決議の成否は判定せず、結果だけを記録する。監査役会の決議は省略できないので、決議の省略の提案の会議体を `WRITTEN_RESOLUTION_BODIES`（株主総会と取締役会）に分けた。`0058_resolution_audit_boards.sql` で会議体のCHECKを変えるために会議の版の表を作り直し、監査役会の出席者の区分と監査役会の議事録の署名をtriggerでも確かめる。CLIの一覧の絞り込みとMCPの道具の説明はまだ監査役会を挙げない。
- 在庫のcontext（`commerce/inventory`）を加えた。置き場と在庫の品目を有効日付きの版で持ち、品目は商品の識別子と版を指す。入庫（購買の識別子を任意で指す）、出庫（受注の識別子を任意で指す）、置き場の間の移動、調整を追記だけで記録し、数量は品目の最小の単位の整数で持つ。負の在庫は既定で拒み、過去の日付の記録も後の日の在庫で確かめる。置き場と日ごとの棚卸は、確定すると帳簿の数との差を棚卸の差異の調整として同じバッチで足し、数えた日までの記録を締め、訂正は確定の版で新しい調整を足す。ある日の在庫の数と、品目の版で選んだ移動平均法か総平均法の評価（法人税法施行令28条1項1号の規則の版）を読める。不変条件は新しいmigrationのtriggerでも確かめる。HTTP、CLI、MCPの入口、権限の登録、危険度の宣言はまだ無い。
- 請求書に送る相手の連絡先（`contact`）を加えた。社外の連絡先の識別子と版で指し、下書き、訂正、交付の版で、取引先の主体（社外の組織とその部署か、社外の人物）の連絡先で、指す版が最新で取り消されておらず、交付の日に有効なことを同じバッチで確かめる。連絡先を指すには `contact` の機能と `contact:read` が要る。交付した版の連絡先は変えず、`0056_invoice_contacts.sql` のtriggerも拒否する。受け手の名称は取引先の名称の写しのまま持ち、宛先は請求書に写さない。公開操作として連絡先の `read-subject-contact` と取引先の `read-counterparty-subject` を加えた。以前の版のように `contact` を省いた請求書は連絡先を指さない。
- 個人情報の請求の開示と消去に株主名簿の記載をつないだ。開示の書き出す元に `shareholder` を加え、請求者の社外の人物に名簿の側で今結び付いている記載を、株主名簿の公開の読み取りで探して記載の版、結び付けの版、持株とともに書き出し、記載の識別子と版だけを請求の記録に残す。消去の引き渡しの対象に株主名簿の記載（`shareholder`）を加え、社外の人物の請求で、その記載が今結び付いているときだけ受け付け、名簿の記載は消さずに法定の保存（会社法121条、125条）を理由として残す。どちらも株主名簿の機能と個人の株主の情報の参照権限（`shareholder:personal:read`）を求め、確かめられなければ記録せずに拒否する。破壊的な変更で、合成側の消去の引き渡し（`PrivacyErasurePreparation.handOff`）は請求者を三つ目の引数に受け取る。
- 株主総会と取締役会の出席者、議事録の署名者、決議の省略の対象者と監査役を、Companyの役職の任期（office-assignment）から役員等の任期（officer）に移した。破壊的な変更で、出席者、対象者、監査役、提案した人の `office_assignment_id` を `officer_id` に改め、固定した版は任期の識別子と版、区分、人物か法人か、兼ねる従業員、社外の旨、任期の始まりと退任の日、代表取締役の任期の版を持つ。社内の職位と役職は固定しない。従業員でない社外取締役と社外監査役も出席し、署名し、同意か異議を述べられる。出席者の区分に会計参与（`accounting_advisor`）を加え、法人のときは職務を行うべき社員の氏名を書いたとおりに残し、署名は求めない。取締役は取締役の任期、監査役は監査役の任期を指し、代表取締役の任期では出席させない。再任の日に前と後の任期で同じ人物を重ねると `resolution_officer_holder_duplicate` で拒み、在任しない任期は `resolution_officer_not_found`、区分の違う任期は `resolution_officer_kind_mismatch` にする。読み取り `readCompanyOfficeHolders` は使う所が無くなったので除いた。移行は `0055_resolution_officers.sql` で、固定した版のtriggerを作り直し、役職の任期を指していた会議と提案は関連する記録ごと `resolution_legacy_revisions` に元の形のまま移す。
- 通報と相談の窓口に、通報ごとの利益相反の排除、新しい受付の知らせ、運用の実績の概要のための集計を加えた。担当者は自分を外すと申し出るか、指定を持つほかの従業員を外したと記録でき、外された担当者はその通報を一覧、中身、状態の版、記録の追記、監査、除外の記録のどれでも読み書きできず、無い通報と同じく見つからないとし、拒否を通報の監査に残す。外されていないことは読み書きと同じバッチでも確かめる。外したことと取り消したことは、記録した人と外された従業員の識別子だけで通報の監査に残る。本人が申し出た除外は誰も取り消せず、ほかの担当者の記録は外された本人でない担当者だけが取り消せる。新しい受付の知らせは毎時の定期起動が前の日までの受付だけを日と担当者ごとに一度だけSystemの通知で送り、件数、種類、中身、通報の識別子を載せない。集計は受け付けた年度ごとに受付、対応中、終了、是正の措置ありを数え、`WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT`（既定は5）より少ない件数と、差から求まる件数を伏せる。年度の始まりは法人プロフィールの定めに従う。通報者からの添付は、Systemの添付が持ち主のアカウントと時刻を持つため受け付けない。APIは `/api/compliance/whistleblowing-exclusions`、`/api/compliance/whistleblowing-summaries`、CLIは `base whistleblowing exclusions`、`exclude`、`summary`。表は `0054_whistleblowing_exclusions.sql` が作り、通報の監査の表を操作の種類を足して作り直す。
- 役員等の任期（`company/officer`）を加えた。取締役、代表取締役、監査役、会計参与、執行役、代表執行役、会計監査人の任期をCompanyの資源 `officer` として版で持ち、従業員でない社外取締役と社外監査役もCompanyの人物を指して記録できる。従業員を兼ねるときは同じ人物の従業員を添え、会計参与と会計監査人は法人を名称と任意の法人番号で記録する。選任の日、就任の日、任期満了の予定の日、退任の日と理由（任期満了、辞任、解任、死亡、その他）、選任と退任の決議の不透明な識別子を持ち、期間は就任の日から退任の日の翌日までの半開区間にする。社外の旨は取締役と監査役にだけ届け出たとおりに記録し、要件は判定しない。会社版の排他、冪等キーの再送、訂正する版と証拠は他のCompanyの資源と同じ規則で扱い、区分と人物の固定、参照、退任の扱いはtriggerでも確かめる。書き込みには新しい権限 `officer:manage`（Companyでは `officer:write`）を求め、危険度は高とする。APIは `/api/company/officers`、CLIは `base company officers list|save`、MCPは `company_officers_list` と `company_officers_save`。会議の出席者を固定する合成側の読み取り `readCompanyOfficers` を加えた。移行は `0053_company_officers.sql`。
- 通報と相談の窓口（`compliance/whistleblowing`）を加えた。公益通報とハラスメントの相談（パワーハラスメント、セクシュアルハラスメント、妊娠・出産・育児休業などに関するもの、カスタマーハラスメント）を匿名か記名かで受け付け、送った人のアカウント、主体、セッション、IPアドレス、要求の識別子、時刻を通報の表にも監査にも残さない。合成の入口は受け付けと確認の経路にセッションを結び付けず、資格のヘッダーを外し、運用の記録も残さない。受け付けると160ビットの確認の番号を返してハッシュだけを残し、通報者はサインインせずに番号で状態と担当者からの通知を確かめ、情報と人事発令の識別子を足せる。誤った番号は時刻だけで数えて上限で止める。中身に触れられるのは、指定の案、Systemの承認、指定された本人の受諾を経た担当者の人の本人だけで、ロール、権限、管理者、監査の閲覧、AI、機械用資格情報では読めない。担当者は受け持つ種類の通報の状態の版を足し、調査の経過、是正の措置、通報者への通知を追記し、読み書きと拒否はSystemの監査と別の表に識別子と版だけで残る。周知の記録も版で残す。MCPのツールは持たず、CLIは担当者の操作だけを持つ。危険度の宣言に、読み取りも含めて人の本人のセッションに限る `humanOnly` を加えた。承認手続きは `WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE` で指定する。
- 株主総会と取締役会（`governance/resolution`）を加えた。会議は会議体（株主総会、取締役会）、開催日と時刻、場所とオンラインの方法、議長、出席者、議題、状態（予定、開催、取りやめ）を版で持ち、出席する取締役と監査役はCompanyの役職の任期、職位、役職を、株主は株主名簿の記載を会議の日の版で固定する。議題ごとに可決、否決、撤回、報告の結果を任意の賛否の数と特別の利害関係がある取締役とともに記録し、決議が有効かは判定しない。議事録は下書きから確定し、確定した版は変えず、訂正は理由を付けた新しい版にする。取締役会の議事録は、確定する版について出席した取締役と監査役の全員に外で検証できた署名の記録がそろうまで確定しない。決議の省略は提案、提案した人、対象者と監査役を提案した日の版で固定し、対象者の全員の同意で決議とし、最後の同意が届いた日時を決議の日時にする。監査役の異議があれば決議にせず、取締役会の提案には定款の定めの版を求める。議事録と決議の省略の書面の備置きの最後の日（株主総会の議事録は本店10年と支店の写し5年、取締役会の議事録と同意の書面は本店10年）を示す。閲覧と謄写の請求は請求者、種類、理由、受け付けた日、裁判所の許可の参照とともに受け付け、応じたか拒んだかと理由を記録する。議題の結果、議事録の確定、意思表示、請求を拒んだ記録は人が本人のセッションで行う。請求者の名前は `resolution:inspection` を持つ人にだけ返す。APIは `/api/governance/meetings`、`/api/governance/meetings/:meeting`、`/api/governance/meetings/:meeting/resolutions`、`/api/governance/meetings/:meeting/minutes`、`/api/governance/meetings/:meeting/signatures`、`/api/governance/written-resolutions`、`/api/governance/written-resolutions/:writtenResolution`、`/api/governance/written-resolutions/:writtenResolution/consents`、`/api/governance/resolution-articles`、`/api/governance/resolution-inspections`、CLIは `base resolution`、MCPは `resolution_meetings`、`resolution_meeting_detail`、`resolution_meeting_save`、`resolution_result_record`、`resolution_minutes_save`、`resolution_signature_record`、`resolution_written_records`、`resolution_written_detail`、`resolution_written_save`、`resolution_consent_record`、`resolution_articles`、`resolution_articles_save`、`resolution_inspections`、`resolution_inspection_save`。権限は `resolution:read`、`resolution:write`、`resolution:decide`、`resolution:inspection`、機能キーは `resolution`。`0051_resolutions.sql` で `company:root` に権限を付ける。株主名簿に、ある日に有効な記載の版を返す公開の読み取りを加えた。
- 株主名簿（`governance/shareholder`）を加えた。株式の種類は名前と発行済みの総数を有効日とともに版で持ち、有効日は最後の異動の日より前にできない。株主名簿の記載は個人か法人かの別と、名簿に書いたとおりの名前と住所を版で持ち、社外の人物や従業員と自動で結び付けない。社外の人物か組織との結び付けは人が本人のセッションで根拠とともに版で残し、記載は自分の値を持ち続ける。株式の異動は譲渡、発行、消却、分割、併合、その他の種類、有効日、株主と種類ごとの増減、取得した日、株券の番号、根拠（Systemの添付の識別子とハッシュか文書の説明）、決めた日と決めた人と参照を持ち、追記だけで過去を変えない。異動は有効日の順にだけ足し、持株が負になる異動と、触れた種類の持株の合計が有効日の発行済みの総数と合わない異動を拒む。異動の記録は人が本人のセッションで行う。譲渡の承認と名義書換の可否は判定しない。株券の番号は株券発行会社だけ `SHAREHOLDER_CERTIFICATES_ISSUED=true` で記録できる。ある日の名簿を有効な版から組み立てて返す。閲覧と謄写の請求は請求者の区分（株主、債権者、その他）と名前、明らかにした理由、受けた日、応じたか拒んだか、応じた日を版で持ち、拒む事由は会社法125条3項の4つに限り、拒んだ記録は人が本人のセッションで行う。個人の株主の氏名と住所、請求者の名前は `shareholder:personal:read` を持つ人にだけ返し、持たない人には記載の識別子と持株だけを返す。読んだ識別子と版を監査に残す。社外の人物か組織に結び付いた記載を他のcontextへ渡す公開の照会を持つ。保存期間は導入先が定める。APIは `/api/governance/shareholder-classes`、`/api/governance/shareholders`、`/api/governance/shareholders/:shareholder`、`/api/governance/shareholders/:shareholder/links`、`/api/governance/shareholder-movements`、`/api/governance/shareholder-register`、`/api/governance/shareholder-inspections`、CLIは `base shareholder`、MCPは `shareholder_classes`、`shareholder_class_save`、`shareholder_records`、`shareholder_detail`、`shareholder_save`、`shareholder_link`、`shareholder_movements`、`shareholder_movement_record`、`shareholder_register`、`shareholder_inspections`、`shareholder_inspection_save`。権限は `shareholder:read`、`shareholder:personal:read`、`shareholder:write`、`shareholder:link`、`shareholder:movement`、`shareholder:inspection`、機能キーは `shareholder`。`0050_shareholders.sql` で `company:root` に権限を付ける。
- 事故と漏えいの記録（`compliance/incident`）を加えた。事故は発見した日時、発見者（Systemの主体か文字）、種類（漏えい、滅失、毀損、不正なアクセス、誤送信、その他）、影響を受けた記録の参照（持ち主の種類、識別子、版）、人数の見込みと根拠、区分（要配慮個人情報、財産的な被害のおそれ、不正の目的のおそれ、1,000人超）、担当者の従業員、状態を版で持ち、発見した日時と発見者は最初の版から変えない。影響を受けた記録には個人データを写さない。調査、封じ込め、復旧、再発防止の経過は追記だけで、訂正は同じ種類の記録を一度だけ指す新しい記録として足し、元の記録を残す。根拠はSystemの監査と運用監視の記録の識別子だけを持つ。報告の要否の判定は人が本人のセッションで、使った事故の版と事実、判定した日時、結果とともに記録し、変えるときは理由を求めて前の版を残す。この基盤は判定せず、区分と人数の見込みから報告が要るかもしれない目印だけを示す。期限は発見した日時から、知った日で選ぶ規則の版（施行規則8条、2022年4月1日と2024年4月1日の版）で求め、判定の前でも示す。速報は3日から5日の目安で法令の期限ではないことを示し、確報は知った日を1日目として30日目、不正の目的のおそれがあれば60日目で、土日と年末年始の閉庁日を後ろへ送る。国民の祝日はまだ持たない。GDPRの72時間は `INCIDENT_GDPR_APPLIES=true` のときだけ示す。期限の近い対応中の事故を一覧でき、担当者に未了の期限をSystemの通知で一度だけ知らせる。委員会、監督機関、本人などへ送った報告と通知は、送った日時と内容の参照（添付の識別子とハッシュか本文のハッシュ）だけを人が記録し、ここからは送らない。すべての操作に参照の権限を求め、読んだ識別子と版を監査に残す。APIは `/api/compliance/incidents`、`/api/compliance/incidents/:incident`、`/api/compliance/incidents/:incident/entries`、`/api/compliance/incidents/:incident/judgments`、`/api/compliance/incidents/:incident/reports`、`/api/compliance/incidents/:incident/reminders`、`/api/compliance/incident-deadlines`、CLIは `base incident`、MCPは `compliance_incident_records`、`compliance_incident_detail`、`compliance_incident_save`、`compliance_incident_entries`、`compliance_incident_entry_append`、`compliance_incident_judgment_save`、`compliance_incident_report_record`、`compliance_incident_remind`、`compliance_incident_deadlines`、権限は `incident:read`、`incident:write`、`incident:judge`、`incident:report`、機能のキーは `incident`。表は `0049_incidents.sql` が作り、`company:root` に権限を付ける。
- 個人情報の請求と提供記録（`compliance/privacy`）を、新しい分類 `compliance` の最初のcontextとして加えた。`@open-base/core/compliance/*` で参照できる。請求は種類（開示、訂正、利用停止、消去、第三者提供の停止、第三者提供の記録の開示）、請求者（社外の人物、従業員、台帳にいない人）、代理人と権限を示す書類の種類、対象の範囲、受け付けた日時、利用者が決めた回答の期日、状態を版で持ち、種類、請求者、代理人、受け付けた日時は最初の版から変えない。法定の期限は計算しない。状態は受付、本人確認中、対応中、応じた、一部に応じた、断った、取り下げの決まった遷移だけを許す。本人確認と、応じた、一部に応じた、断ったの記録は人が本人のセッションで行い、応じる前に請求者と代理人の本人確認を求める。一部に応じると断るは、案を書いた版を `PRIVACY_REQUEST_APPROVAL_PROCEDURE` の手続で申請し、本人以外の承認を経て記録する。開示は本人の問い合わせと提供の記録を書き出し、識別子と版だけを残す。訂正は持ち主の業務で直した版を参照し、利用の停止は止めた範囲を残す。消去は従業員をSystemの個人データの消去の申請に、問い合わせを問い合わせの消去に引き渡し、保存期間との衝突や保全を消去できない理由として残し、直接は消さない。第三者提供と受領の記録は相手、所在国、本人、項目、根拠、記録の作り方を持ち、施行規則21条と25条に従って、契約書などで代えた記録は最後の提供から1年、それ以外は3年の保存期限を決める。保有個人データの公表事項は版で持つ。APIは `/api/compliance/privacy-requests`、`/api/compliance/privacy-requests/:privacyRequest/verifications`、`/api/compliance/privacy-requests/:privacyRequest/actions`、`/api/compliance/privacy-requests/:privacyRequest/disclosures`、`/api/compliance/privacy-requests/:privacyRequest/erasures`、`/api/compliance/privacy-provisions`、`/api/compliance/privacy-notices`、CLIは `base privacy`、MCPは `compliance_privacy_request_records`、`compliance_privacy_request_save`、`compliance_privacy_verifications`、`compliance_privacy_verification_record`、`compliance_privacy_actions`、`compliance_privacy_action_record`、`compliance_privacy_disclose`、`compliance_privacy_erasure_hand_off`、`compliance_privacy_provision_records`、`compliance_privacy_provision_save`、`compliance_privacy_notice_records`、`compliance_privacy_notice_save`、権限は `privacy:read`、`privacy:write`、`privacy:disclose`、`privacy:erase`、`privacy:provision:read`、`privacy:provision:write`、`privacy:notice:write`、機能のキーは `privacy`。表は `0048_privacy.sql` が作り、`company:root` に権限を付ける。訂正の版を確かめるため、社外の人物に版の存在を確かめる公開の読み取りを加えた。
- 問い合わせと対応履歴（`support/inquiry`）を、新しい分類 `support` の最初のcontextとして加えた。`@open-base/core/support/*` で参照できる。問い合わせは件名、内容、経路（メール、電話、フォーム、チャット、対面、その他）、受け付けた日時、相手、個人の顧客か事業者か、担当者、状態を版で持ち、件名、内容、経路、受け付けた日時、相手は最初の版から変えない。相手は社外の人物（任意でその人物の連絡先）、組織、取引先、社内の従業員を各所有者の公開操作で確かめて指すか、台帳にいない相手として名前、住所、名乗った法人番号を受け取ったまま残す。担当者はSystemの人かエージェントの主体で、アカウントが有効なものに限る。状態は新規、対応中、返事待ち、解決、終了、再開の決まった遷移だけを許し、再開は同じ問い合わせを続ける。回答とメモは追記だけで、訂正は同じ種類の記録を一度だけ指す新しい記録として足し、元の記録を残す。回答は記録するだけで送らない。台帳にいない相手の人物か組織への結び付けは提案と確定を版で持ち、確定は人の本人の確認か法人番号の一致に限る。カスタマーハラスメントの事案は申し出た日と従業員とともに記録し、`INQUIRY_HARASSMENT_ROLE` に設定したロールへ一度だけ引き上げ、引き上げた事案のある問い合わせは `inquiry:escalated:read` を持つ人にだけ見せる。社外の人物ごとの書き出しを開示の請求に使える。`INQUIRY_RETENTION_DAYS` の保存期間を過ぎた終了した問い合わせと、個人番号が紛れ込んだ問い合わせの文字列を空にし、消去の区分、人、日時を残す。自由記述の個人番号は検査用数字が合うものを拒否する。内部通報は受け付けず、添付はまだ受け付けない。APIは `/api/support/inquiries`、`/api/support/inquiries/:inquiry/entries`、`/api/support/inquiries/:inquiry/links`、`/api/support/inquiries/:inquiry/harassment`、`/api/support/inquiries/:inquiry/erasure`、`/api/support/inquiries/disclosure`、CLIは `base inquiry`、MCPは `support_inquiry_records`、`support_inquiry_save`、`support_inquiry_entries`、`support_inquiry_entry_append`、`support_inquiry_links`、`support_inquiry_link_save`、`support_inquiry_harassment`、`support_inquiry_harassment_save`、`support_inquiry_disclosure`、`support_inquiry_erase`、権限は `inquiry:read`、`inquiry:write`、`inquiry:link`、`inquiry:harassment`、`inquiry:escalated:read`、`inquiry:disclose`、`inquiry:erase`、機能のキーは `inquiry`。表は `0047_inquiries.sql` が作り、`company:root` に権限を付ける。問い合わせから使うため、社外の連絡先、取引先、組織に公開の読み取りを、Systemに有効な主体を確かめる公開操作を加えた。
- 分類 `party` を `external` に改めた（`.docs/decisions/006-party-identity-and-relationship.md` の一段目）。コードは `packages/core/src/contexts/external/counterparty` と `external/contact`、スキーマは `database/schema/external`、参照は `@open-base/core/external/*` に移した。APIは `/api/party/counterparties` を `/api/external/counterparties`、`/api/party/contacts` を `/api/external/contacts` に改め、旧URLの別名は用意しない。機能の文書は `.docs/features/external` に移した。データの移行を避けるため、表の名前（`counterparty_catalog_revisions`、`contact_catalog_revisions`）、機能のキー（`counterparty`、`contact`）、権限のキー（`counterparty:`、`contact:`）、CLIのコマンドとMCPの道具の名前は変えていない。
- 社外の組織（`external/organization`）と社外の人物（`external/person`）を加えた。組織は名称、別名、任意の法人番号、状態を版で持ち、法人番号は13桁で法人番号の指定等に関する省令2条の検査用数字が合うものだけを受け付け、別の組織が持つ番号は持てない。部署は一つの組織の中の木として、期間ごとの名称と親の部署で持ち、改称と親の付け替えは新しい期間、統合と廃止は最後の期間の終了日と終わり方で記録する。親と統合先は同じ組織の部署に限り、子の期間は親の期間で覆い、どの日にも循環させない。組織の部署をすべて読んで確かめ、読んでから保存までに部署が変われば保存のバッチを取り消す。ある日の組織図を読める。人物は氏名、読み、状態を版で持ち、同名でも統合しない。組織、部署、人物へのメモは読める人を絞り、閲覧した識別子と版だけを監査に残し、本文は監査に含めない。期間と循環の検査は `lib/period` の部品を使い、Companyの組織とは業務のモデルを共有しない。APIは `/api/external/organizations`、`/api/external/organizations/:organization/departments`、`/api/external/organizations/:organization/chart`、`/api/external/organizations/:organization/notes`、`/api/external/people`、`/api/external/people/:person/notes`、CLIは `base organization` と `base person`、MCPは `external_organization_records`、`external_organization_save`、`external_organization_department_records`、`external_organization_department_save`、`external_organization_chart`、`external_organization_note_records`、`external_organization_note_save`、`external_person_records`、`external_person_save`、`external_person_note_records`、`external_person_note_save`、権限は `organization:read`、`organization:write`、`organization:note:read`、`organization:note:write`、`person:read`、`person:write`、`person:note:read`、`person:note:write`、機能のキーは `organization` と `person`。表は `0045_external_organizations_people.sql` が作り、`company:root` に権限を付ける。所属、連絡先、取引先と担当者を組織と人物へ写すことは二段目で行い、法人どうしの関係は作らない。
- 社外の所属（`external/affiliation`）を加え、社外担当者（`external/contact`）を社外の連絡先に改め、取引先に主体を持たせた（`.docs/decisions/006-party-identity-and-relationship.md` の二段目）。所属は人物、組織、任意の部署、任意の役職名、半開区間の期間と終わり方（退職、異動、不明）を版で持ち、兼任はできるが、同じ人物、組織、部署の期間は重ねない。部署を指す所属は、その組織の部署が存在した期間に含まれることを組織の公開操作で読み、読んだ部署の版を保存と同じバッチで確かめる。異動と退職は人物と組織の版とは別に所属の版で記録する。所属には相手側の決裁の流れでの役割（起案、決裁、影響、利用者）を、記録した人、根拠、確かめた日とともに付け、メモを残せる。連絡先は人物、所属、組織、部署のどれかが持つメールアドレス、電話番号、住所を一件ずつ、用途と有効期間とともに版で持ち、メールアドレスには宣伝のメールの同意と拒否を日付と根拠とともに残し、消すことも日を前に戻すこともできない。取引先は組織か人物を主体として必ず指し、主体は変えられず、一つの組織か人物を二つの取引先から指せない。取引先を保存するには主体の種類の機能と参照の権限が要る。APIは `/api/external/affiliations`、`/api/external/affiliations/:affiliation/roles`、`/api/external/affiliations/:affiliation/notes`、CLIは `base affiliation`、MCPは `external_affiliation_records`、`external_affiliation_save`、`external_affiliation_role_records`、`external_affiliation_role_save`、`external_affiliation_note_records`、`external_affiliation_note_save`、権限は `affiliation:read`、`affiliation:write`、`affiliation:note:read`、`affiliation:note:write`、機能のキーは `affiliation`。`/api/external/contacts` の入力と出力は連絡先の形に変わり、MCPの `contact_records` と `contact_save` は `external_contact_records` と `external_contact_save` に改めた。CLIの `base contact` は持ち主で絞る形に変わった。機能 `contact` の前提は `counterparty` から `person`、`organization`、`affiliation` に変わったので、`counterparty,contact` を有効にしていた配備は前提の機能も有効にする。`0046_external_affiliations_contacts.sql` は既存の取引先ごとに同じ識別子の組織（区分が個人なら人物）を作って主体を指す版を一つ足し、旧い社外担当者を名前やアドレスで寄せずに一人ずつ人物にし、メールアドレスと電話番号を人物の連絡先に、法人・団体の取引先への所属を所属に写す。旧い所属の終了日は翌日を終了日とする半開区間に直す。旧い `contact_catalog_revisions` は読むだけにし、新しい版を足せないようにした。連絡先と取引先の両方の権限を持つロールには人物、組織、所属の権限を、取引先を書けるロールには組織の参照の権限を付ける。取引先の最新の版が一つ増えるので、契約、購買、請求、消費税で取引先の版を固定する呼び出しは版を読み直す。請求書の送付先が連絡先を指す形は次の段階で加える。
- 固定資産と償却（`accounting/fixed-asset`）を加えた。資産の名前、種類、取得日、供用の日、取得価額（円の整数）、利用者が判定した耐用年数、償却の方法と処理の区分（定額法、200%定率法、一括償却資産、少額の資産、中小企業者等の特例）、償却資産の申告の種類、組織の単位、所在の市町村を版として登録し、訂正、除却と売却、申請の取り下げを版で足す。取得価額が基準以上の登録、償却の計算に依る訂正、すべての除却と売却は、申請の版を記録した人以外の承認を受けて記録する。少額の資産と一括償却資産の上限、特例の上限と期限、定額法と200%定率法の率と備忘価額は取得日で選ぶ規則の版で持ち、条文で確かめていない値は機能の文書に要確認として残した。期間の償却は事業年度と最後の月を指定し、資産ごとに前の記録の次の月から月割りで記録して合計を仕訳の下書きにし、特例の事業年度の上限と同じ月の二度の記録をドメインとtriggerの両方で拒む。除却と売却は除却の月までの償却、益と損、仕訳の下書きを固定する。期間の償却と除却は、仕訳の新しい公開操作 `read-journal-date-closure` で締めた期間を拒み、締めとの競合を保存と同じバッチで確かめる。償却の予定と、1月1日に持っていた資産を市町村ごとに並べた償却資産の申告の材料を読める。APIは `/api/accounting/fixed-assets`、`/api/accounting/fixed-assets/runs`、`/api/accounting/fixed-assets/:asset/schedule`、`/api/accounting/fixed-assets/property-tax`、CLIは `base fixed-asset`、MCPは `fixed_asset_records`、`fixed_asset_save`、`fixed_asset_schedule`、`fixed_asset_runs`、`fixed_asset_run`、`fixed_asset_property_tax`、権限は `fixed_asset:read`、`fixed_asset:write`、`fixed_asset:depreciate`、`fixed_asset:dispose`、機能のキーは `fixed-asset` で、前提の `journal` が無効なら無効になる。設定は `FIXED_ASSET_APPROVAL_PROCEDURE`、`FIXED_ASSET_APPROVAL_THRESHOLD_YEN`、`FIXED_ASSET_JOURNAL_ACCOUNTS`。表は `0044_fixed_assets.sql` が作り、`company:root` に権限を付ける。減損、備品の個体との結び付け、耐用年数の表、申告書の作成は作らない。
- 統治の分類（`governance`）を加え、最初のcontextとして規程と労使協定（`governance/regulation`）を加えた。`@open-base/core/governance/*` で参照できる。就業規則、その他の規程、時間外・休日労働の協定、その他の協定を、本文、施行日、終了日、協定の上限の値、更新の担当者、Systemの添付の内容と名前で固定した原本とともに版として下書きする。種類は変えず、時間外・休日労働の協定は終了日を必須にする。直前の下書きの版を本文にした申請を、その下書きを記録した人以外が承認したときだけ確定し、確定の版に通し番号を付ける。確定した版は変えず、改定は要点を持つ下書きを足し、施行日を前の確定の版より後にする。取消は一度も確定していない下書きだけ。周知（方法と日付）、届出、意見の聴取の事実を手続きの記録として追記し、誤った記録は理由とともに取り消す。手続きが法令に足りるかは判定しない。協定の終了日の `notice_days` 日前から終了日まで、更新の担当者にSystemの通知で知らせた記録を足せる。従業員は周知を記録した確定の版を一度だけ確認として記録する。ある日に有効な版は新しい公開操作 `read-effective-regulations` が規程ごとに一つ選び、その日までに周知を記録していない版は前の版に戻さず渡さない。APIは `/api/governance/regulations`、`/api/governance/regulations/effective`、`/api/governance/regulations/:regulation/events`、`/api/governance/regulations/:regulation/acknowledgments`、CLIは `base regulation`、MCPは `regulation_records`、`regulation_save`、`regulation_effective`、`regulation_events`、`regulation_event_record`、`regulation_acknowledgments`、`regulation_acknowledge`、権限は `regulation:acknowledge`、`regulation:read`、`regulation:write`、機能のキーは `regulation`。確定に使う承認の手続きは `REGULATION_APPROVAL_PROCEDURE` で指定する。表は `0043_regulations.sql` が作り、`company:root` に権限を付ける。社内告知での周知、勤務予定と残業申請からの上限の値の読み出し、確定した版の廃止、本文の差分の自動の計算、周知の対象者の固定は作らない。
- 予算と実績（`accounting/budget`）を加えた。年度（1か月から12か月）と組織の単位（会社全体かCompanyの組織の単位）ごとに、仕訳と帳簿の勘定科目と月の予算を円の整数で版として下書きする。年度と組織の単位は変えず、同じ組織の単位で年度が重なる予算は一つだけ。直前の下書きの版を本文にした申請を、その下書きを記録した人以外が承認したときだけ確定し、組織の単位の予算は確定する日の組織の単位の版を固定する。補正は確定した予算に下書きを足し、確定するまで前の確定の版が有効なまま残る。取消は一度も確定していない下書きだけ。明細の科目は仕訳の新しい公開操作 `read-journal-accounts` で取り消していないことを読み、科目の版を保存と同じバッチで確かめる。予実は確定した会社全体の予算と、仕訳の新しい公開操作 `read-posted-account-totals` で読んだ締めた月の計上した明細の科目と月の合計を、ドメインの純粋な関数で比べ、使った予算の版と申請番号、仕訳の範囲、締めた月、最後に計上した番号、読んだ時刻を返す。仕訳に組織の軸が無いため、組織の単位の予算には予実を返さない。APIは `/api/accounting/budgets`、`/api/accounting/budgets/:budget/variance`、CLIは `base budget`、MCPは `budget_records`、`budget_save`、`budget_variance`、権限は `budget:read`、`budget:write`、機能のキーは `budget` で、前提の `journal` が無効なら無効になる。確定に使う承認の手続きは `BUDGET_APPROVAL_PROCEDURE` で指定する。表は `0042_budgets.sql` が作り、`company:root` に権限を付ける。会社目標の指標への値の受け渡し、組織の単位の実績、確定した予算の取消は作らない。
- 工程と依存（`work/plan`）を加えた。案件（`work/project`）とは別のcontextにし、案件の版と工数を書き換えない。予定か進行中の案件の中に、工程と一日の節目を予定の開始日と終了日、担当者、進み具合、前に終える工程とともに版で登録し、変更と取消を版で足す。工程は親の工程の下に3段まで置け、案件、親、種類は変えない。依存は終了から開始への前後関係だけで、新しく前に置く工程は同じ案件の有効な工程に限り、循環はドメインと再帰の問い合わせを使うtriggerの両方で拒否する。同時に逆向きの依存を足しても後の保存をtriggerが取り消す。工程を取り消しても依存していた工程の記録は残る。一覧は最初の版を当初の予定として現在の予定との差を日数で返し、遅れた工程の影響を後の工程と親の工程へたどって近い順に返す。担当者の日々の作業報告は、工程の今の担当者が今日までの日に一件だけ記録し、本人だけが訂正と取消をする。時間は分の整数で、案件の工数に数えない。完了か取消になった案件には工程も作業報告も足せず、案件の公開操作 `read-open-project` で状態を読み、`require-open-project` の文を保存と同じバッチに並べる。担当者の在籍はCompanyの名簿で確かめる。APIは `/api/work/plans/phases`、`/api/work/plans/phases/:phase/impact`、`/api/work/plans/reports`、CLIは `base plan`、MCPは `plan_phase_records`、`plan_phase_save`、`plan_phase_impact`、`plan_report_records`、`plan_report_save`、権限は `plan:read`、`plan:write`、`plan:report`、機能のキーは `plan` で、前提の `project` が無効なら無効になる。表は `0041_plans.sql` が作り、`company:root` に権限を付ける。依存の種類と待ちの日数、親の付け替え、当初の予定の引き直し、遅れの通知、作業報告からの工数の取り込みは作らない。
- 営業目標と予測（`commerce/target`）を加えた。期間と対象（会社全体、組織、担当者）ごとの受注額の目標を円の整数で、責任者、閲覧の範囲、結び付ける会社目標とともに版で登録し、変更と取消を版で足す。対象の組織と担当者、責任者、閲覧者はCompanyの今日の状態で確かめ、変更できるのは登録した人と今の責任者だけ。閲覧の範囲は登録した人、責任者、担当者の目標の本人、明示した閲覧者に限る。同じ対象と期間の有効な目標は一つだけ。期間ごとに段階の確度を整数の百分率で版に持つ。会社全体の目標の見通しは、成約予定日が期間に入り確定した受注を持たない商談の金額に確度を掛けて切り捨てた見込みと、期間に確定して取り消していない円の受注の合意した総額の実績から、ドメインの純粋な関数で計算し、目標と確度の版、時点、数えた商談と受注の版を結果に残す。見込みの写しは計算した見通しを一度だけ記録し、後の実績と比べられる。商談と受注は各業務の公開操作 `read-forecast-opportunities` と `read-confirmed-order-totals` でWebが読み、写しの保存までに版が足されたらバッチを取り消す。商談（`commerce/opportunity`）に見込みの金額 `amount_yen`（円の整数、未定なら `null`）を加えた。APIは `/api/commerce/targets`、`/api/commerce/targets/probabilities`、`/api/commerce/targets/snapshots`、`/api/commerce/targets/:target/outlook`、CLIは `base target`、MCPは `target_records`、`target_save`、`target_probability_records`、`target_probability_save`、`target_outlook`、`target_snapshot_records`、`target_snapshot_save`、権限は `target:read`、`target:write`、機能のキーは `target` で、前提の `opportunity` と `order` が無効なら無効になる。見通しには `opportunity:read` と `order:read` も要る。表は `0040_targets.sql` が作り、`company:root` に権限を付ける。案件から会社目標を参照する検査は `prepare-objective-reference` に名前を改め、営業目標と共有する。組織と担当者の目標の見通し、円以外の受注、目標値の配分、写しの定期の取得は作らない。
- 会社目標と指標（`goal/objective`）を加えた。会社と組織の期間ごとの目標を、担当の組織、責任者、上位の目標、閲覧の範囲とともに版で登録し、変更、閉じる、取り消すを版で足す。担当の組織、責任者、閲覧者はCompanyの今日の状態で確かめ、変更できるのは登録した人と今の責任者だけ。閲覧の範囲は登録した人、責任者、明示した閲覧者が既定で、担当の組織を主務とする人を加えられる。範囲は最新の版で決め、一覧の問い合わせでも同じ条件で絞る。指標は定義、単位、測り方、小数点以下の桁数、目標値を改定の版で持ち、目標値と実績値は桁数を合わせた十進の文字列で持つ。実績値は時点、記録した人、根拠の参照先、出所とともに記録した時点の指標の版を指し、定義を改定した後も当時の定義を付けて返す。上位の目標の循環、桁数の違う値、古い指標の版への記録、閉じた目標への書き込みはドメインとtriggerの両方で拒否する。案件（`work/project`）は `objective` に上位の目標の識別子と版を指定でき、目標の参照権限と閲覧の範囲を案件の保存と同じバッチで確かめる。APIは `/api/goal/objectives`、`/api/goal/objectives/indicators`、`/api/goal/objectives/measurements`、CLIは `base objective`、MCPは `objective_records`、`objective_save`、`objective_indicator_records`、`objective_indicator_save`、`objective_measurement_records`、`objective_measurement_save`、権限は `objective:read`、`objective:write`、`objective:record`、機能のキーは `objective`。表は `0039_objectives.sql` が作り、`company:root` に権限を付ける。個人の評価の目標からの参照、別の業務の数値の自動の取り込み、達成率の計算は作らない。
- ソフトウェアの契約と割当（`asset/license`）を加えた。サービスの名前、契約の単位、席数、更新日、担当者の従業員を版として登録し、変更と終了を版で足す。参照する契約は識別子、版、契約の相手の取引先で指定し、契約の台帳の公開操作で有効な版かを保存と同じバッチで確かめる。在籍する従業員に席を割り当て、回収した日と担当者を記録する。席数を超える割当、同じ従業員への二つ目の割当、割当より少ない席数、割当が残る契約の終了は、同時の書き込みでもドメインとtriggerの両方で拒否する。割当の一覧は指定した日に従業員が在籍しているかを示し、退職や休職の従業員の割当を自動では回収しない。更新日の近い契約と、契約ごとの割当の数を一覧できる。APIは `/api/asset/licenses` と `/api/asset/licenses/assignments`、CLIは `base license`、MCPは `license_records`、`license_save`、`license_assignment_records`、`license_assignment_save`、権限は `license:read`、`license:write`、機能のキーは `license`。表は `0038_licenses.sql` が作り、`company:root` に権限を付ける。担当者への通知、外部のサービスとの受け渡し、アカウントの発行と停止は作らない。
- 社内告知（`knowledge/announcement`）を加えた。告知の題名、本文、対象（全員、組織、従業員）、掲載の終了日、確認の要否を下書きの版として登録し、掲載した日に対象者をCompanyの在籍と主務の組織から解決して版に固定する。掲載するとSystemの通知の公開操作で対象者に題名を知らせ、題名か本文の訂正では確認した人に知らせて新しい本文の確認を求める。取り下げた告知は変えない。対象者は掲載中の告知の最新の本文の版を確認し、告知を管理する人は対象者ごとの確認を読み、未確認の人に理由とともに知らせる。版、確認、知らせた記録は追記だけで、掲載した後の対象と対象者の変更、古い版の確認、対象者でない人の確認はtriggerも拒否する。APIは `/api/knowledge/announcements`、CLIは `base announcement`、MCPは `announcement_records`、`announcement_save`、`announcement_acknowledgments`、`announcement_acknowledge`、`announcement_remind`、権限は `announcement:read`、`announcement:acknowledge`、`announcement:write`、機能のキーは `announcement`。表は `0037_announcements.sql` が作り、`company:root` に権限を付ける。役職の指定、文書と規程の添付、掲載の予約はまだ無い。
- 危険度（`risk-levels`）の宣言と強制を加えた。`gen:app` が操作の一覧を `apps/web/src/api/route-operations.ts` に生成し、すべての操作の段階を `apps/web/src/api/http/risk/operation-risk.catalog.ts` の型付きカタログで宣言する。宣言の無い操作は拒否する。route登録の共通の入口が、自律のAIに高以上の書き込みを許さず、重大の操作に直前の再認証を求め、再認証できない主体と、AIによる本人確認そのものの操作を拒否する。高以上の書き込みは実行の前に許可を、後に結果を記録し、拒否とともに段階、主体の種類、再認証と承認の照合の結果を `system_operation_controls` に追記する。記録できなければ実行しない。表は `0036_operation_controls.sql` が作る。宣言と統制の一致は `lint:operation-risk` が検査する。仕訳の取消の計上と期間の締めの再認証は、routeの個別の判定から共通の入口へ移した。機械用資格情報で動く自律のAIが高以上の書き込みを呼ぶと403になる。変更理由の必須化、独立した保管先への事前の記録、閲覧の制限は作らない。
- 経費精算（`accounting/expense`）を加えた。在籍する従業員が立て替えた経費を、支払った日、支払先、用途、税込の明細とSystemの添付の証憑とともに下書きし、証憑の内容のハッシュ、名前、形式、大きさ、電子取引データかスキャナ保存か、受け取った日を版に固定して同じバッチで結び付ける。訂正は版を足し、証憑は外さず、受け取りから入力までの日数を記録する。同じ証憑の二重の申請はデータベースも拒否する。税額は消費税の公開操作で領収書の税率ごとに計算し、書かれた税額を再現する端数処理を選び、支払先の登録と、登録の無い相手からの仕入の控除できる割合と上限を規則の版とともに固定する。直前の下書きの版を本文にした申請を本人以外が承認したときだけ承認し、承認した経費は承認を受けた取消と取り消した経費を指す新しい申請で直す。払い戻しは送金せず、精算の権限を持つ本人以外が記録する。`EXPENSE_JOURNAL_ACCOUNTS` を設定すると承認と払い戻しの記録から仕訳の下書きを同じバッチで作る。経費を支払った日、金額、取引先、語、入力までの日数で検索できる。APIは `/api/accounting/expenses`、CLIは `base expense`、MCPは `expense_records`、`expense_save`、権限は `expense:read`、`expense:write`、`expense:audit`、`expense:settle`、機能のキーは `expense`。承認と取消に使う承認の手続きは `EXPENSE_APPROVAL_PROCEDURE`、上限を数える課税期間の初日は `EXPENSE_TAX_PERIOD_START` で指定する。表は `0035_expenses.sql` が作り、`company:root` に権限を付ける。精算金の送金、OCR、タイムスタンプの接続、保存の期限の計算は作らない。
- 請求と入金（`accounting/invoice`）を加えた。請求書を下書きし、直前の下書きの版を本文にした申請を本人以外が承認したときだけ交付し、データベースが交付の番号を振る。発行者の名称と登録番号は交付の日に効力のある自社の消費税の登録情報から写し、税額は消費税の公開操作で一枚につき税率ごとに一回だけ端数処理して、当てた規則の版とともに固定する。受注から作る請求書は確定した受注の明細を写し、契約から作る請求書は有効な契約の版と期間を指し、同じ明細と重なる期間を二度交付しない。交付した請求書は承認を受けた取消と修正した請求書の交付で、返品や値引きは税率ごとに元の額を超えない返還の請求書で直す。入金は一部の入金、払い過ぎ、複数の請求書への消し込みを扱い、同時の消し込みで請求書の残りを超える方をデータベースが拒否する。期日を過ぎた売掛金を一覧でき、`INVOICE_JOURNAL_ACCOUNTS` を設定すると交付と入金の記録から仕訳の下書きを同じバッチで作る。APIは `/api/accounting/invoices`、`/api/accounting/invoices/payments`、`/api/accounting/invoices/receivables`、CLIは `base invoice`、MCPは `invoice_records`、`invoice_save`、`invoice_payment_records`、`invoice_payment_save`、`invoice_receivables`、権限は `invoice:read`、`invoice:write`、`invoice:payment`、機能のキーは `invoice`。交付と取消に使う承認の手続きは `INVOICE_APPROVAL_PROCEDURE` で指定する。表は `0034_invoices.sql` が作り、`company:root` に権限を付ける。書面とPDF、JP PINTの出力、送付、返金、督促は作らない。
- 購買、採用、仕訳、勤怠、受注の承認の確認を、Systemの `workflow/interface/operations/verify-approved-submission` と `read-system-approval-evidence` にまとめた。挙動は変えていない。
- 仕訳と帳簿（`accounting/journal`）を加えた。勘定科目と補助科目を、導入先が決める番号、区分、有効期間の版として定義する。仕訳は2行から1000行の借方と貸方を円の整数で持ち、貸借の一致をドメインとデータベースの両方で確かめる。下書きを訂正し、直前の下書きの版を本文にした申請を本人以外が承認したときだけ計上し、データベースが計上の番号と明細を導く。消費税の区分を付けた行は消費税の公開操作で借方と貸方ごとに計算し、消費税の行と照合して規則の版とともに固定する。月と年度の締めと解除は申請を承認に回してから再認証して確定し、締めた期間の日付の仕訳は計上できない。計上した仕訳は、貸借を入れ替えた取消の仕訳と新しい仕訳で訂正し、取消の仕訳の計上にも再認証を求める。総勘定元帳、補助簿、試算表を任意の期間で返し、仕訳を日付、金額、取引先で組み合わせて検索できる。他のcontextからは `accounting/journal/interface/operations/open-journal-drafts` で元の記録を付けた下書きを受ける。APIは `/api/accounting/journals/accounts`、`/api/accounting/journals/entries`、`/api/accounting/journals/periods`、`/api/accounting/journals/ledgers`、`/api/accounting/journals/trial-balances`、CLIは `base journal`、MCPは `journal_account_records`、`journal_account_save`、`journal_entry_records`、`journal_entry_save`、`journal_ledger`、`journal_trial_balance`、`journal_period_records`、`journal_period_save`、権限は `journal:read`、`journal:write`、`journal:chart`、`journal:close`、機能のキーは `journal`。計上と締めに使う承認の手続きは `JOURNAL_APPROVAL_PROCEDURE` で指定する。表は `0033_journals.sql` が作り、`company:root` に権限を付ける。計算書類、申告書、会計ソフトへの書き出しの形式は作らない。

- 会計の分類（`accounting`）を加え、最初のcontextとして消費税（`accounting/tax`）を加えた。`@open-base/core/accounting/*` で参照できる。税率、飲食料品の1%への引下げと8%のまま残す経過措置、登録の無い相手からの仕入を控除できる割合、一つの相手からの仕入の上限を、施行日付きの規則の版としてコードで持ち、明細の取引の日付で選ぶ。一枚の請求書の税額は税率ごとに対価を合計して一回だけ端数を処理し、税率は有理数で計算する。仕入は相手の登録の期間で取引の日付ごとに判定し、控除できる割合を上限の中と外に分けて示す。返品と貸倒れは元の販売の日の税率で計算する。自社と取引先の消費税の登録情報（課税事業者か、登録番号と登録の期間、登録を確かめた日と方法、自社の端数処理）を版として追記し、取引先は保存と同じバッチで取引先の版を確かめる。計算は保存せず、請求と仕訳が結果と規則の版を記録に固定する。APIは `/api/accounting/taxes/profiles`、`/api/accounting/taxes/calculations`、`/api/accounting/taxes/deductions`、`/api/accounting/taxes/rules`、CLIは `base tax`、MCPは `tax_profile_records`、`tax_profile_save`、`tax_calculate`、`tax_deduction`、`tax_rules`、権限は `tax:read` と `tax:write`、機能のキーは `tax`。取引先の登録情報を保存するには `counterparty` の機能と `counterparty:read` も要る。表は `0032_taxes.sql` が作り、`company:root` に権限を付ける。申告書の作成、特例の選択、課税区分の判定、税額の保存と集計の書き出しはしない。

- 採用の台帳（`talent/recruitment`）を加えた。求人を、明示する労働条件、選考の段階、選考に関わる従業員、候補者の情報を消去するまでの日数とともに版で持つ。候補者と応募を受け付け、面接の評価、段階の進行、不採用、取下げ、訂正、取消を版として追記する。候補者と応募は、応募が属する求人の最新の版で選考に関わる従業員だけが読み書きでき、閲覧を監査に記録してから返す。内定の案はSystemの承認に回し、案を記録した人と異なる人が承認した案の版だけを内定にして、募集の時の条件と違う項目を版に残す。承諾した候補者は、会社の台帳に登録した従業員の識別子を一度だけ記録して引き渡す。選考を終えた候補者は求人ごとの期限の後か本人の求めで消去し、消去した事実と識別子だけを残す。候補者の欄は氏名と連絡先と覚え書きに限り、自由記述の個人番号を拒否する。APIは `/api/talent/recruitments/postings`、`/api/talent/recruitments/applications`、`/api/talent/recruitments/erasures`、CLIは `base recruitment`、MCPは `recruitment_posting_records`、`recruitment_posting_save`、`recruitment_application_records`、`recruitment_application_save`、`recruitment_erasure_records`、`recruitment_erasure_execute`、権限は `recruitment:read`、`recruitment:write`、`recruitment:erase`、機能のキーは `recruitment`。内定に使う承認の手続きは `RECRUITMENT_OFFER_PROCEDURE` で指定する。表は `0031_recruitments.sql` が作り、`company:root` に権限を付ける。従業員台帳への登録と、期限を過ぎた候補者の自動の消去はまだ無い。

- 購買と外注の台帳（`commerce/purchase`）を加えた。社内の依頼を版で記録して申請の本文をSystemの承認に回し、承認を受けた依頼の版だけを、明示事項と内容のハッシュを固定した発注にできる。受領、検査とやり直し、不適合の通知、価格の協議の申し出と応答、支払いを済ませた事実、変更、訂正、取消を版として追記する。取適法とフリーランス法の対象かを取引の類型と申告された規模から発注日の規則の版で判定し、判定できなければ対象として扱う。対象の発注は明示事項に値か未定の理由と予定の日を求め、支払期日を受領した日から60日以内に限る。手形は選べない。支払期日かその上限が近い発注と過ぎた発注を `due_by` で一覧できる。取引先と、指定した契約は保存と同じバッチで確かめる。APIは `/api/commerce/purchases`、CLIは `base purchase`、MCPは `purchase_records` と `purchase_save`、権限は `purchase:read` と `purchase:write`、機能のキーは `purchase` で、前提の `counterparty` が無効なら無効になる。発注に使う承認の手続きは `PURCHASE_REQUEST_PROCEDURE` で指定する。表は `0030_purchases.sql` が作り、`company:root` に権限を付ける。支払いそのものはしない。

- 取引先との契約の台帳（`commerce/contract`）を加えた。締結、変更、更新、訂正、解約、誤登録の取消を版として追記し、期限を過ぎても自動で更新の版を作らない。更新か終了の判断が要る日までの契約を `due_by` で一覧できる。原本は本人が預けた添付を内容を固定して紐付ける。APIは `/api/commerce/contracts`、CLIは `base contract`、MCPは `contract_records` と `contract_save`、権限は `contract:read` と `contract:write`、機能のキーは `contract` で、前提の `counterparty` が無効なら無効になる。表は `0029_contracts.sql` が作り、`company:root` に権限を付ける。受注と購買からの参照はまだ無い。

- `@open-base/core` の版を、リリースの暦日をsemverとして有効にした `YYYY.MMDD.N` で付ける。手順はREADMEの「リリース」にある。coreは `noUncheckedIndexedAccess` でも型検査を通す。

- migrationの正本を `apps/web/src/db/migrations` から `packages/core/migrations` へ移した。ファイルの名前と内容は変えていない。配備の `apps/web/wrangler.jsonc` は、DBの `migrations_dir` を `../../packages/core/migrations` に書き換えること。`@open-base/core` は `pnpm pack` でdistとmigrationを含む配布物を作れるようになった。

- 機能のキー、権限のキー、CLIのコマンド名、MCPの道具の名前を、業務のcontextの名前へそろえた。旧名は受け付けない。付与済みのロールの権限は `0028_context_permission_keys.sql` が書き換える。配備の `ENABLED_OPT_IN_APPS` と `DISABLED_DEFAULT_APPS` は新しいキーへ書き換えること。
  - 機能のキーは一つのcontextごとに切り替える。`development` は `development`、`meeting`、`survey`、`attendance` は `shift`、`schedule`、`leave`、`customer` は `counterparty`、`contact`、`sales` は `opportunity`、`activity`、`quotation`、`order`、`assets` は `equipment`、`booking`、`knowledge` は `document`、`apps` は `collection`、`client-project` は `project`、`work-execution` は `routine`、`performance-review` は `review` になる。`contact`、`activity`、`quotation`、`order`、`booking` は、前提の `counterparty`、`opportunity`、`quotation`、`equipment` が無効なら無効になる。
  - 権限のキーは `apps:` を `collection:`、`asset:` を `equipment:`、`article:` を `document:`、`customer:` を `counterparty:`、`performance_review:` を `review:`、`response:` を `survey_response:`、`client_project:` を `project:`、`work_execution:` を `routine:` に改めた。`:` の後ろの操作は変えていない。判定する箇所の無い `asset:manage`、`document:manage`、`document:read:all`、`review:administer` は付与済みのロールから取り除いた。
  - CLIは `base apps` を `base collection`、`base client-project` を `base project`、`base work` を `base routine`、`base customer` を `base counterparty`、`base article` を `base document`、`base asset` を `base equipment`、`base response` を `base survey-response` に改めた。
  - MCPは `apps_` を `collection_`、`client_project_` を `project_`、`work_record`、`work_definitions`、`work_save_definition`、`work_runs`、`work_delete_definition` を `routine_` で始まる名前、`customer_` を `counterparty_`、`article_` を `document_`、`asset_` を `equipment_`、`response_` を `survey_response_` に改めた。現場アプリの運用ログの操作名も同じ名前になる。
  - 取引先の拡張台帳のID `ext:customer` と、案件の外部台帳の参照の種類 `customer` は、保存済みの記録と外部との取り決めに結び付くため変えていない。

- 分類とcontextの名前を単数の名詞にそろえ、APIのパスを `/api/<分類>/<資源>` に改めた。旧URLの別名は用意しない。対応は次のとおり。人材は `/api/talent/...`（評価、育成、面談、調査、回答、称賛）、取引先は `/api/party/counterparties` と `/api/party/contacts`、商取引は `/api/commerce/...`（商談、活動、見積、受注）、業務は `/api/work/projects`、`/api/work/tasks`、`/api/work/routines`、備品は `/api/asset/equipment` と `/api/asset/bookings`、知識は `/api/knowledge/documents`、現場アプリは `/api/app/collections`。

- 対象外の年末調整の権限 `year_end_adjustment:manage` と `year_end_adjustment:read:all` を権限の一覧から外し、付与済みのロールからも取り除いた。判定する箇所が無く、付与しても何も許可していなかった。

- 責任の出所の切替を記録するときの確認を、Companyが採用した記録だけで行うようにした。これまでの確認はリポジトリに無い表を参照していたため、切替の記録が必ず失敗していた。出所の表と採用の記録の一致は、出所を持つ業務が自分のmigrationで確かめる。migrationのtriggerとviewが存在する表だけを参照することを検査に加えた。

- 業務の表の名前を、所有するcontextの名前を接頭辞にした形へ改めた。`0025_context_table_names.sql` が既存の表、索引、trigger、viewを改名し、保存済みの行はそのまま残る。対応は次のとおり。評価は `performance_review_*` から `review_*`、案件は `client_project_*` から `project_*`、作業依頼は `system_work_*` から `tasks`、`task_revisions`、`task_evidence`、業務の実行は `work_execution_*` から `routine_*`、取引先は `customer_catalog_revisions` から `counterparty_catalog_revisions`、現場アプリは `app_*` から `collection_*`、文書は `article_catalog_revisions` から `document_catalog_revisions`、備品は `asset_catalog_revisions` から `equipment_catalog_revisions`、調査の回答は `response_catalog_revisions` から `survey_response_catalog_revisions`。

- 顧客、商品、案件のAPIをそれぞれ `/api/party/counterparties`、`/api/catalog/offerings`、`/api/work/projects` に移した。

- 人事評価のAPIを `/api/performance-review` から `/api/talent/reviews` に変更した。過去の承認記録は維持する。

- 作業依頼のAPIを `/api/system/work-items` から `/api/work/tasks`、CLIを `base tasks`、MCPを `tasks_` 接頭辞に変更した。
- 業務実行台帳のAPIを `/api/work-execution` から `/api/work/routines` に変更した。
- 型付きクライアントのパス変数に対象名を使う。作業依頼では `:id` が `:task` になる。

## v2026.11.15 - 2026-11-15

### 追加

- Webの画面を、申請、評価、通知、従業員、組織、顧客・サービス・案件、業務の実行、アカウント、運用と監査まで広げた。ホームは承認待ちの一覧にした。
- Webの画面は見るだけにした。作成・変更・削除・取消はCLIとMCPで行う。
- 承認・却下・差し戻しは、サイドバーの無い専用の画面（`/decisions/...`）で人が行う。CLIとMCPは判断をせず、その画面のURLを示す。
- 判断のAPIは、人がブラウザーでサインインした画面からの要求だけを受け付ける。デバイス認証のセッション、access token、機械credentialには、判断を記録せずに判断の画面のURL（`decision_url`）を返す。
- CLIとMCPから、APIの機能を全て使えるようにした。アカウント、ロール、Principal、Companyの正本と履歴、監査、外部接続、添付、消去と保存記録、作業の依頼、通知、申請の管理を足した。
- CLIに `step-up` を足した。直前の本人確認のトークンを取り、本人確認が要るコマンドの `--step-up` に渡す。MCPは `step_up_token` で受け取り、パスワードは受け取らない。
- root ロールに顧客・商品サービス・受託案件の権限を含め、root を持つ人が一人でも台帳を扱えるようにした。
- 自分の申請の一覧の応答に、申請の種類の名前を足した。
- サイドバーの下に、配色（ライト・ダーク・システム）の切り替えを足した。
- 全ページと製品の部品を管理するStorybook、APIを起動せずに画面を開けるモックのアプリ、その操作・アクセシビリティ検査とE2Eを足した。開発のときだけ、画面の部品を読んで操作できる橋渡しを読み込む。
- 開発支援プラグインのプロジェクト設定を追加し、開発・検証・レビューの手順を共有した。

### 変更

- UIを、shadcnの配布形式の部品集（`web/src/components/ui`）へ移した。画面はヘッダー・サイドバー・ページの三つの領域でできており、色は役割のtokenで決める。領域の中の画面の移動はサイドバーの子項目に置く。
- 画面をSPAにし、サーバーはloaderの実行と認可だけを行うようにした。サイドバーの枠はレイアウトが一度だけ描き、画面の移動は再読み込みなしで行う。
- すべての応答に検索エンジン向けのnoindexを付けた。
- CLIの `employees register` で、パスキーとOIDCの配備では初期パスワードを渡さないようにした。

## v2026.11.05.4 - 2026-11-05

### 修正

- v2026.11.05.3 の migration が破壊的な変更の確認で配備できなかったため、許可の印を付けた。

## v2026.11.05.3 - 2026-11-05

### 追加

- 実行履歴のない業務定義を全revisionごと削除する `DELETE /api/work-execution/definitions/:slug?expected_revision=` を追加した。`work_execution:manage` を持つ人だけが使え、実行履歴のある定義は409で拒否する。削除したslugは新しい定義として登録し直せる。

### 変更

- サインイン（パスワード、パスキー、OIDC）、パスキー登録、CLI端末の承認の画面をshadcn/uiで作り直した。トップはサインインしていなければサインインへ移り、サインイン後は承認待ち、未読の通知、`dashboard:view` を持つ人には会社の指標を表示する。

## v2026.11.05.2 - 2026-11-05

### 追加

- OIDCの配備で、CLIのaccess tokenを短命のcodeに替えてブラウザのセッションへ引き継ぐ `POST /api/auth/cli/browser-code` と `GET /api/auth/cli/callback` を追加した。引き継いだセッションは委任として扱い、承認や再認証には使えない。

## v2026.11.05 - 2026-11-05

### 修正

- root ロールに `work_execution:read` / `manage` / `record` を含め、root を持つ管理者が一人でも業務台帳を扱えるようにした。

## v2026.11.04 - 2026-11-04

最初のタグ付きリリースです。この版までの主な変更を記録します。

### 追加

- AI業務実行台帳（`work-execution`）。業務定義の版管理と、agentの機械認証・人の報告による実行記録を追加。opt-in Appとして提供する
- 業務カタログ、顧客、提供サービス、顧客案件の追跡を追加
- 目標管理と評価をCLIとMCPから設定できるようにした
- Service Bindingによる照会と操作を追加

### 修正

- 初期データのINSERTを親から順に並べ、外部キー制約を有効にした新規DBへの再生で失敗しないようにした。生成されるDBは変わらない
- 従業員プロフィールに認証済みアカウントの識別情報を含めるようにした
- Service Binding経由の要求で冪等性を保つようにした
- OIDCで再ログインを求め、配備設定を一つにまとめた

### 変更

- Better AuthとVoidを使う構成へ移行し、APIを `/api` で提供するようにした
- サインイン方式をパスキー、OIDCなど3方式から選べるようにした
