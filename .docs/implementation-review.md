# 実装と検品の記録

[調査時点の全機能と受入例](feature-readiness.md)を起点に、修正内容と検証の結果を記録する。調査した版は `62fa71f28`。ここでの検品は共通基盤が守る範囲を対象とする。個別の事業場の法適用、実配信、帳票、外部サービスの停止、復旧訓練は[導入時の検収](operational-acceptance.md)で別に確かめる。

機能名は現在の仕様にリンクする。主な指摘ごとに、調査時点から何が変わったか、どの試験で確かめたかを記録する。チェックを入れるのは実装と対象試験を検品したとき。全体の検査結果は以下にまとめた。

## 検収結果

2027年1月2日、共通基盤の対象75機能をローカルで検収した。調査時の優先度で、業務の確定前に直すものが5件、本格運用前に整えるものが50件、対象と規模に応じて見直すものが20件。試験に使ったのは架空の会社と従業員の記録。公開版や導入先の環境には反映していない。

- `vp run check` は成功。型、配布物、553操作の認可と危険度、所有者の依存、未使用コード、整形を検査した。静的検査はエラーなし。警告は変更前の136件から134件になった。
- `vp run test` は成功。単体2,689件、ローカルD1の統合2,471件、CLI 73件の計5,233件が通過した。別に、基盤の初期化、本人確認、再認証、機械主体、作業承認、通知と監査の受入試験も通過した。
- [支払依頼と口座の試験](../packages/core/src/contexts/procurement/payment-request/infrastructure/repositories/payment-request.repository.d1.test.ts)では、取引先が無い口座と、保存前に古くなった口座で失敗した。取引先と有効な口座の版を先にそろえ、依頼の保存後に口座を訂正する手順で、古い承認の拒否、訂正前の番号の閲覧範囲と閲覧の監査を確認した。

## 導入時に残る確認

- [勤怠](attendance-compliance.md)では勤務制度、週の起算日、法定休日と実際の休憩、本人への通知の到達を確認する。勤務も予定も登録されていない人は在籍者と突き合わせる。日をまたぐ勤務は出勤日基準の合計だけで休日の時間を決めない。
- [固定資産](features/accounting/fixed-assets.md)では、1998年の基準を閣議決定の要綱と判例で確かめた。1998年4月から1999年3月までの取得は事業年度を指定し、1月1日に除却・売却した資産は申告先に扱いを確認する。
- [小さな会社での運用](small-company.md)では、送金、税務申告、給与の計算、長期の独立保管など、別の手段に任せる業務の担当者と照合に使う記録を決める。事業場ごとの法令適合性や本番環境の復旧・配信はこの試験だけでは判定できない。

## 機能をまたぐ確認

- [機能一覧・法令・権限の検査](../scripts/web/feature-catalog.test.ts)を追加。法令から機能への13件の参照漏れを直し、機能から法令への456件と一致させた。権限はロールに設定する名称に統一した。会社内部の資格は[会社への変換](../apps/web/src/api/http/company/to-company-actor-grants.ts)で確認する。修正前に2試験が失敗し、修正後は3試験とも成功。
- 勤怠の月計では同じ会社と期間の予定、勤務、休暇を照らし合わせる。打刻の原本、重複が解消していない時間、法定の判定に使える情報を区別する。退職時には社員の操作権限を閉じ、管理者の例外操作に対象者と根拠を残す。
- 購買から支払、請求書の下書きから交付と入金、経費から仕訳まで、後日の取消や設定変更が旧版の根拠を変えないことを確認する。
- アカウントと在籍の状態、権限、勤務先の判断資格、操作経路、再認証の要否を区別する。MCPの旧名と新名、HTTPで同じ条件を満たすことを確認する。

## 追加で見つけた問題と再検査

- [勤務予定の変更と取消](../apps/web/src/routes/attendance.shifts.d1.test.ts)。開始後の予定を本人だけで将来に動かせると、元の日の無打刻が一覧から消えた。変更前後の時間、理由と対象の版を承認に結び、承認で移した後の再変更にも承認を求める。
- [健康管理の月計](../apps/web/src/routes/attendance.totals.d1.test.ts)。未退勤だけの月を超過ゼロと扱わない。未確定の内訳を示し、集計可能な分ですでに超過すれば見落とさない。[法定休日の境界](../packages/core/src/contexts/attendance/shift/interface/queries/read-shift-month-totals.test.ts)は、出勤日基準の合計と別に確認が要る勤務の版を返す。
- [毎日の確認](small-company.md)。本人の[申請・作業・未読の照会](../apps/web/src/mcp/tests/workday.test.ts)に加え、[リモートMCPとローカルDB](../apps/web/src/worker/collection.d1.test.ts)で作業の権限を付与し、取り消した。参照できない状態と未処理がゼロの状態を分けて返す。
- [従業員の識別子](features/company/workforce.md)。会社台帳で受け付ける識別子が、異動や退職後に一部の台帳で使えなかった。移行前の版、索引、追記の制限と照合し、識別子に空白を含めない条件をそろえた。運転日誌と営業目標では[D1のパターン長の上限](https://developers.cloudflare.com/d1/platform/limits/)を超えて保存できない失敗も再現した。空白文字を範囲で表すよう直し、該当する二つの試験ファイルを再検査した。

## 既存の記録を移すとき

共通構成の移行は `0163` から `0174` まで順に適用する。部分導入時の選択は[配備の手順](deployment.md)を参照。復元用に元の記録と鍵を確保し、空の環境で復元できることを確認してから切り替える。移行後の書き込みを元に戻す手順は別に用意する。

- 勤務の重なり、長時間勤務の通知、受注残の照合、退職時の確認と議事録の署名を扱う。通知の配達、貸与品や外部アカウントの回収、原本の長期保存が実際に完了したかは、処理した担当者が照合する。
- [ソフトウェアの割当](../apps/web/src/api/http/asset/license-employees-migration.d1.test.ts)、[社内告知](../apps/web/src/api/http/knowledge/announcement-employees-migration.d1.test.ts)、[健康記録](../apps/web/src/routes/safety.health.d1.test.ts)、[運転記録](../apps/web/src/routes/safety.driving.d1.test.ts)、[規程](../apps/web/src/routes/governance.regulations.d1.test.ts)、[事故、問い合わせと通報](../apps/web/src/api/http/compliance/compliance-employees-migration.d1.test.ts)、[工程](../apps/web/src/routes/work.plans.d1.test.ts)では、移行前の記録を使って確認する。実際の導入先のデータや鍵は試験に使わない。

## 業務の確定前

- [x] [F301 出退勤](features/attendance/attendance-shifts.md)。前日の未退勤を訂正中も当日の原打刻を受け付ける。再送で増えず、重複中の締めを拒否。訂正の判断後に再計算する。 [試験1](../apps/web/src/routes/attendance.shifts.d1.test.ts)、[試験2](../apps/web/src/routes/attendance.totals.d1.test.ts)
- [x] [F303 休暇の届出と取得](features/attendance/leave.md)。付与間での移動を読み取り中に検出して再読を要求。在籍最終日の代行は対象期間と権限を絞り、時間と日で同じ残高を使う。 [試験](../apps/web/src/routes/attendance.leave.grants.d1.test.ts)
- [x] [F702 購買と外注](features/commerce/purchasing.md)。従業員を使わない法人の役員数を発注時と訂正時に調べる。発注時の申告を残し、根拠不足と受領からの期日超過を拒否。 [試験](../apps/web/src/routes/commerce.purchases.d1.test.ts)
- [x] [F802 請求と入金](features/accounting/invoicing.md)。売上日ごとに発行者登録の有効期間を照合。登録前・空白期間の売上を含む一括交付を断り、適格分を分けて交付する。交付済み分は後から入金、取消できる。 [試験](../apps/web/src/routes/accounting.invoices.d1.test.ts)
- [x] [F803 経費精算](features/accounting/expenses.md)。課税期間の短縮時も年度単位で未登録先の対象仕入を集計。非課税や過年度の支出を除き、訂正後の再照合と累計の閲覧範囲も検査。 [試験](../apps/web/src/routes/accounting.expenses.d1.test.ts)

## 本格運用前

- [x] [F101 会社と従業員台帳](features/company/workforce.md)。移行した従業員の識別子を打刻、履歴、勤務予定、月計、休暇付与まで変換せず渡す。 [試験](../apps/web/tests/company/open-employee-identifier.integration.d1.test.ts)
- [x] [F203 1対1の面談](features/talent/meetings.md)。面談の名称、記録、理由で番号候補を拒否。新規と訂正を断って過去版が変わらないこと、MCPから転送しないことを確認。 [試験1](../apps/web/src/routes/talent.development.d1.test.ts)、[試験2](../apps/web/src/mcp/tests/privacy-input.test.ts)
- [x] [F204 記名アンケート](features/talent/surveys.md)。設問、各回答、理由を検査。一つの回答に混入したときは全体を断り、訂正前の版を維持。 [試験1](../apps/web/src/routes/talent.surveys.d1.test.ts)、[試験2](../apps/web/src/mcp/tests/privacy-input.test.ts)
- [x] [F311 労働安全衛生の記録](features/safety/occupational-health.md)。期間外、取消済みの勤務を除き採用した勤務の版を固定。長時間勤務の算定と面接、通知、産業医への提供を分離。 [試験1](../apps/web/src/routes/safety.health.d1.test.ts)、[試験2](../apps/web/src/routes/attendance.shifts.notices.d1.test.ts)
- [x] [F402 社外の連絡先](features/external/contacts.md)。今日までに有効な同意だけを使い、拒否のある宛先を同日・未来の同意で復活させない。 [試験](../apps/web/src/routes/marketing.campaigns.members.d1.test.ts)
- [x] [F401 取引先](features/external/customers.md)。名称、別名、取引先番号、理由を検査。連続した法人番号の一部を拾わず、拒否した入力を返さない。 [試験1](../apps/web/src/routes/external.counterparties.d1.test.ts)、[試験2](../apps/web/src/mcp/tests/privacy-input.test.ts)
- [x] [F413 リード](features/marketing/leads.md)。宛先を変えて過去の同意を持ち越せない。同一宛先の別リードや転記先でも拒否を照合。 [試験1](../apps/web/src/routes/marketing.leads.$lead.conversion.d1.test.ts)、[試験2](../apps/web/src/routes/marketing.campaigns.members.d1.test.ts)
- [x] [F501 作業依頼](features/work/tasks.md)。MCPの新旧名は専用画面のURLだけを返す。本人の同一サイト内の画面、責任者、再認証、成果の版、再送を検査。 [試験1](../apps/web/tests/system/system-work-item-route.integration.d1.test.ts)、[試験2](../apps/web/src/mcp/tests/decision-tools.test.ts)、[試験3](../apps/web/src/worker/gateway.d1.test.ts)
- [x] [F503 AI業務実行台帳](features/work/work-execution.md)。定義と実行内容を検査。機械と人が同じ要約を記録しようとする例でも拒否。外部への送信前の制御は送信する側が持つ。 [試験1](../apps/web/src/routes/work.routines.definitions.$slug.replacement.d1.test.ts)、[試験2](../apps/web/tests/work/routine.integration.d1.test.ts)、[試験3](../apps/web/src/mcp/tests/privacy-input.test.ts)
- [x] [F804 消費税](features/accounting/consumption-tax.md)。通信販売で印刷等の準備完了日、提示日、申込日、引渡日を分けた。適用条件と根拠がそろう例で旧税率を確認。 [試験](../apps/web/src/routes/accounting.taxes.d1.test.ts)
- [x] [F603 知識管理](features/knowledge/knowledge.md)。記事本文、出典の位置、理由を含めた自由記述を検査。添付は記事の検査対象に含めず、画像を調べたとは扱わない。 [試験1](../apps/web/src/routes/knowledge.documents.d1.test.ts)、[試験2](../apps/web/src/mcp/tests/privacy-input.test.ts)
- [x] [F004 申請と承認](features/system/approvals.md)。同じ段階で判断が競合し、再試行までに停止された判断者の票を採用しない。 [試験](../apps/web/src/routes/company.application-requests.$applicationRequest.d1.test.ts)
- [x] [F008 運用監視](features/system/observability.md)。例外名、符号、制約名、呼び出し位置から番号が漏れる二例を再現。修正後にログと外部送信用の内容に残らず、要求番号で照合できることを確認。配備先の通信ログは別途点検する。 [試験1](../apps/web/src/api/error-response/handle-api-error.test.ts)、[試験2](../apps/web/src/api/error-response/sentry-options.test.ts)
- [x] [F102 組織と判断資格](features/company/organization.md)。兼務の終了後は兼務先の上長を判断候補から除き、主務の上長を残す。 [試験](../apps/web/tests/company/company-assignment-resource-projection.integration.d1.test.ts)
- [x] [F409 社外の組織](features/external/external-organizations.md)。組織の調査値を変更後も発注時の申告と根拠を復元。 [試験](../apps/web/src/routes/commerce.purchases.d1.test.ts)
- [x] [F502 クライアント案件](features/work/client-project.md)。同じ限定案件の担当交代前後で、前任と後任の工程、請求予定、売上計上の履歴、既存の添付本体の開示を一続きに確認。 [試験](../apps/web/src/routes/knowledge.files.d1.test.ts)
- [x] [F806 固定資産と償却](features/accounting/fixed-assets.md)。旧年度の根拠を確認できない場合と賦課期日当日の除却を識別。未確認の算定を確認済みにしない。旧制度に対する算定の妥当性は未検証。 [試験](../apps/web/src/routes/accounting.fixed-assets.d1.test.ts)
- [x] [F902 株主名簿](features/governance/shareholder-register.md)。発行済み総数だけが更新されたときに差を検出し、異動を再送しても二重に加算しない。 [試験](../apps/web/src/routes/governance.shareholders.d1.test.ts)
- [x] [F001 認証とアカウント](features/system/identity.md)。停止前に得たブラウザーと端末の資格を使っても、停止後の要求は拒否される。 [試験](../apps/web/src/worker/gateway.d1.test.ts)
- [x] [F002 ロールと権限](features/system/roles-and-permissions.md)。委任取消と権限変更を競合させ、取消が先なら保存を戻し、再送でも権限を追加しない。 [試験](../packages/core/src/contexts/access/authorization/interface/queries/authorize-delegated-role-change.d1.test.ts)
- [x] [F003 AIの代理実行と例外権限](features/system/ai-authority.md)。自律実行を許す範囲の空一覧、資格の取り違え、有効中と期限直後を検査。保管や再試行の間に切れた委任も拒否する。 [試験](../apps/web/src/api/http/risk/control-operation.d1.test.ts)
- [x] [F005 監査と証跡](features/system/audit.md)。別の空の保存先に戻し、件数の変わらない改変、失効の巻き戻しと添付の復活を検出した。 [試験](../scripts/web/verify-restoration.test.ts)
- [x] [F006 通知と外部連携](features/system/notifications-and-integrations.md)。月の超過時間の境界を検査。通知先本人の確認、未達と代替の連絡、産業医への提供、取消を分けて記録する。 [試験1](../apps/web/src/routes/attendance.shifts.notices.d1.test.ts)、[試験2](../packages/core/src/contexts/attendance/shift/domain/values/shift-month.value.test.ts)
- [x] [F007 接続方式](features/system/connection-profiles.md)。HTTPと二つのMCPの接続資格、宛先、閲覧範囲を照合し、権限取消を次の操作に反映する。 [試験1](../apps/web/src/worker/collection.d1.test.ts)、[試験2](../apps/web/src/worker/gateway.d1.test.ts)
- [x] [F009 危険度](features/system/risk-levels.md)。重大な操作で独立保管を必須にすると、受領に失敗したときに変更せず、受領できた要求だけを実行する。 [試験](../apps/web/src/api/http/risk/control-operation.d1.test.ts)
- [x] [F103 人事発令](features/company/personnel.md)。台帳の未回収、未確認と外部の未回収を区別。担当と確認の根拠を退職の版に結び、復職や対象の変更後に古い確認を流用しない。 [試験](../apps/web/src/routes/company.employee-lifecycle.offboarding.d1.test.ts)
- [x] [F206 採用](features/talent/recruitment.md)。他の応募が残る人の一括消去を断る。採用の引き渡しで選考の記述を持ち出さない。 [試験](../apps/web/src/routes/talent.recruitments.d1.test.ts)
- [x] [F312 安全運転管理者の業務](features/safety/safe-driving.md)。運転時刻と酒気帯び確認の前後を照合し、後からの確認や取消を区別。実施自体の監督は管理者が行う。 [試験](../apps/web/src/routes/safety.driving.d1.test.ts)
- [x] [F415 取引先の口座](features/external/bank-accounts.md)。申請後に口座の版が変わった場合は再確認を表示。旧承認で新口座の支払依頼を確定しない。送金は対象外。 [試験](../apps/web/src/routes/accounting.payment-requests.d1.test.ts)
- [x] [F417 取引前の確認](features/external/screenings.md)。同日の相反する結果と最新結果の失効を再確認へ。ページ外も含む閲覧資格と監査を確認。 [試験](../apps/web/src/routes/external.screenings.d1.test.ts)
- [x] [F414 キャンペーン](features/marketing/campaigns.md)。配信直前の指定版で両台帳、人物、所属を照合。許可されたときにだけ根拠版を返す。実送信と配信結果の取得は導入先。 [試験](../apps/web/src/routes/marketing.campaigns.members.d1.test.ts)
- [x] [F405 見積](features/commerce/quotations.md)。見積の再提示前後を別々に復元し、受注が採用した版と照合。 [試験1](../apps/web/src/routes/commerce.orders.d1.test.ts)、[試験2](../apps/web/src/routes/commerce.quotations.d1.test.ts)
- [x] [F701 契約](features/commerce/contracts.md)。原本と担当変更履歴を引き継ぐ。期限前の担当者確認と通知の到達・外部宛の再送管理は導入先。 [試験](../apps/web/src/routes/commerce.contracts.d1.test.ts)
- [x] [F704 署名の記録](features/commerce/signatures.md)。金額の記載なし、未入力、ゼロ円を分けて検索し、原本・検証資料の閲覧を確認。証明書の検証と署名の実施は導入先。 [試験1](../apps/web/src/routes/commerce.signatures.d1.test.ts)、[試験2](../apps/web/src/routes/commerce.signatures.$signature.revisions.$revision.documents.$attachmentId.d1.test.ts)
- [x] [F408 問い合わせと対応履歴](features/support/inquiries.md)。終了と保存期間を確認して本文を消去。開示と再送でも閲覧範囲を守り、処理の記録は残す。 [試験](../apps/web/src/routes/support.inquiries.d1.test.ts)
- [x] [F801 仕訳と帳簿](features/accounting/journals.md)。新規のローカルDBに復元して年度、金額、相手先から検索し、訂正前後の原本と監査を照合した。実運用の鍵と長期保管先での復旧訓練は導入時に行う。 [試験](../apps/web/src/routes/accounting.journals.entries.$entry.revisions.$revision.evidence.$attachmentId.d1.test.ts)
- [x] [F901 株主総会、取締役会、監査役会](features/governance/corporate-meetings.md)。訂正前後の議事録、署名と検証資料を版ごとに取得する。長期保管先での再検証は導入時に行う。 [試験](../apps/web/src/routes/governance.meetings.d1.test.ts)
- [x] [F911 通報と相談の窓口](features/compliance/whistleblowing.md)。担当者全員を除外した後に別の指定と受諾で引き継げる。通報の内容を運用ログに残さない。 [試験1](../apps/web/src/routes/compliance.whistleblowing-exclusions.d1.test.ts)、[試験2](../apps/web/src/worker/gateway.d1.test.ts)
- [x] [F912 事故と漏えいの記録](features/compliance/incidents.md)。追加の閉庁日に合わせて確報の期限を動かし、詳細、一覧と通知を照合。未割当の事故は通知に頼らず一覧で確認する。 [試験](../apps/web/src/routes/compliance.incidents.d1.test.ts)
- [x] [F606 ソフトウェアの契約と割当](features/asset/licenses.md)。移行者の席を退職の点検に含め、回収と再送で空きを一度だけ戻す。利用先での停止は担当者が確認する。 [試験1](../apps/web/src/routes/asset.licenses.d1.test.ts)、[試験2](../apps/web/src/routes/company.employee-lifecycle.offboarding.d1.test.ts)
- [x] [F607 社用車](features/asset/vehicles.md)。期限を種類ごとに絞り、更新前の日誌から当時の車両を参照。利用の停止は運用担当が行う。 [試験1](../apps/web/src/routes/asset.vehicles.d1.test.ts)、[試験2](../apps/web/src/routes/safety.driving.d1.test.ts)
- [x] [F608 記録に付けるファイル](features/knowledge/files.md)。契約原本を一般添付に転用させず、別に登録した資料は削除後に本体まで確認。契約の各版の原本を引き続き取得できる。 [試験1](../apps/web/src/routes/commerce.contracts.$contract.revisions.$revision.documents.$attachmentId.d1.test.ts)、[試験2](../apps/web/src/routes/knowledge.files.d1.test.ts)
- [x] [F605 社内告知](features/knowledge/announcements.md)。掲載後に加わった従業員に別の告知で周知。元の対象者や確認数は変えず、規程の周知と確認は当該版で管理する。 [試験1](../apps/web/src/routes/knowledge.announcements.d1.test.ts)、[試験2](../apps/web/src/routes/governance.regulations.d1.test.ts)
- [x] [F604 現場アプリ](features/app/connected-apps.md)。保管先が応答しなければ代理の権限を付与しない。復旧後の再送で受領証と確定を一件ずつ突合。受領証の欠落や改変も検出する。 [試験](../apps/web/src/worker/collection.d1.test.ts)
- [x] [F302 勤務予定と残業申請](features/attendance/attendance-schedules.md)。指定した週起算日と法定休日を使い、通常制の週超過と日超過を区分。月初の前週、無打刻日と許可された休暇も照合。変形労働や個別の適用可否は別途確認する。 [試験1](../apps/web/src/routes/attendance.totals.d1.test.ts)、[試験2](../packages/core/src/contexts/attendance/shift/domain/values/shift-month.value.test.ts)
- [x] [F406 受注](features/commerce/orders.md)。固定額の契約で上限管理を選択した場合、競合した受注も合計で判定。取消済みの受注を除く。 [試験](../apps/web/src/routes/commerce.orders.d1.test.ts)
- [x] [F703 在庫](features/commerce/inventory.md)。引当、出荷、直接出庫を受注明細ごとに数え、競合しても受注数量を超えないよう保存時にも制限。 [試験](../apps/web/src/routes/commerce.inventory.d1.test.ts)
- [x] [F809 支払依頼](features/accounting/payment-requests.md)。購買の期日までに満たない分割分を承認前に明示。履歴に現在の照合結果を混ぜない。 [試験](../apps/web/src/routes/accounting.payment-requests.d1.test.ts)
- [x] [F903 規程と労使協定](features/governance/regulations.md)。勤務日に対応する協定の版を照合できる。届出・周知の不足や取消を識別し、打刻は妨げない。 [試験1](../apps/web/src/routes/governance.regulations.d1.test.ts)、[試験2](../apps/web/src/routes/attendance.totals.d1.test.ts)
- [x] [F913 個人情報の請求と提供記録](features/compliance/privacy-requests.md)。本人確認、保全、承認を照合し、期限内の健康記録を残して対象分だけを処理。請求側に健康記録の本文を返さない。 [試験](../apps/web/src/routes/safety.health.d1.test.ts)

## 対象と規模に応じた見直し

- [x] [F202 スキル・資格・研修](features/talent/skills-and-training.md)。変更後の登録日も確認し、修了を登録前日に訂正できず、同日には訂正できる。再訂正でも同じ日を下限とする。 [試験](../apps/web/src/routes/talent.development.d1.test.ts)
- [x] [F205 ピアボーナス](features/talent/recognition.md)。枠は協定世界時で替わる。日本時間の月初九時の直前と直後を区別し、前月の取消で当月の残りを増やさない。 [試験](../apps/web/src/routes/talent.recognition.d1.test.ts)
- [x] [F411 社外の所属](features/external/external-affiliations.md)。異動日には新しい所属の連絡先だけを候補にし、過去の応対先は以前の所属で開ける。 [試験](../apps/web/src/routes/external.affiliations.d1.test.ts)
- [x] [F403 商品・サービス](features/catalog/offerings.md)。商品と条件を改めても、提示した見積版、特約と受注時の確認根拠が変わらない。広告と提示原本は別途保管する。 [試験](../apps/web/src/routes/commerce.orders.d1.test.ts)
- [x] [F805 予算と実績](features/accounting/budgets.md)。部門再編後も訂正した実績を元の部門で締め直す。未承認の予算補正を反映しない。 [試験](../apps/web/src/routes/accounting.budgets.d1.test.ts)
- [x] [F602 施設予約](features/asset/facility-bookings.md)。付替えと施設の停止の順を入れ替え、元の予約を失わず、停止と予約を両立させない。 [試験](../apps/web/src/routes/asset.equipment.d1.test.ts)
- [x] [F104 役員等の任期](features/company/officers.md)。任期の末日を含む予定を抽出し、退任後に候補から外す。決議と訂正の根拠を版で照合する。 [試験](../apps/web/src/routes/company.officers.d1.test.ts)
- [x] [F105 休業日の暦](features/company/company-calendar.md)。年をまたぐ照会では翌年の暦がない場合に断り、登録後に会社の休業日を除く。 [試験](../apps/web/src/routes/company.calendars.d1.test.ts)
- [x] [F410 社外の人物](features/external/external-people.md)。入社後にメールアドレスの社外リンクを外し、検索対象から外れることと以前の人物の識別子と版が残ることを確認。 [試験](../apps/web/src/routes/external.people.registrations.d1.test.ts)
- [x] [F404 商談](features/commerce/sales-pipeline.md)。商談から受注を照合し、根拠の版、差額と訂正を確認。取消分は合計に含めず、円で比較できないときは区別する。 [試験](../apps/web/src/routes/commerce.orders.d1.test.ts)
- [x] [F412 活動](features/commerce/activities.md)。打合せの記録を削除しても、提示・受注した条件を見積と受注の記録から読み出せる。 [試験](../apps/web/src/routes/commerce.orders.d1.test.ts)
- [x] [F407 営業目標と予測](features/commerce/sales-targets.md)。部署の移管後も前月の写しを保持。移管後の組織の集計と区別する。 [試験](../apps/web/src/routes/commerce.targets.d1.test.ts)
- [x] [F504 工程と依存](features/work/project-plans.md)。担当交代と訂正、締め後の誤記を区別。再開できる案件を再開し、版を指定して訂正し再度締めた。 [試験](../apps/web/src/routes/work.plans.d1.test.ts)
- [x] [F807 請求の予定](features/accounting/billing-plans.md)。三回払いの二回目だけを取り消し、再送しても該当回だけが未請求に戻る。 [試験](../apps/web/src/routes/accounting.invoices.d1.test.ts)
- [x] [F505 会社目標と指標](features/goal/company-goals.md)。責任者と閲覧者を交代。後任の指標更新を受け付け、外れた閲覧者には旧版も渡さない。 [試験](../apps/web/src/routes/goal.objectives.d1.test.ts)
- [x] [F601 備品と施設](features/asset/assets.md)。紛失後に過去の点検を記入しても貸出を再開せず、所在の再確認と点検者を照合する。 [試験](../apps/web/src/routes/asset.equipment.d1.test.ts)
- [x] [F201 目標管理と評価](features/talent/performance-review.md)。評価票の内容を開示せず、対象者と未作成者を含む提出率を集計。固定名簿の差し替えと対象外の評価票を拒否。 [試験](../apps/web/tests/talent/review-authorization.integration.d1.test.ts)
- [x] [F416 与信の限度額](features/external/credit-limits.md)。見直しの前日通知を再送しても増やさず、新決定の効力発生まで元の額を返す。 [試験](../apps/web/src/routes/external.credit-limits.d1.test.ts)
- [x] [F418 使う人の報告](features/support/feedback.md)。返信と終了、再開を報告者だけに一度ずつ知らせる。題と本文を転記せず、権限を失った報告者に新たな通知を送らない。 [試験](../apps/web/src/routes/support.feedback.d1.test.ts)
- [x] [F808 売上の計上](features/accounting/revenue-schedules.md)。月ごとの仕訳案を一度だけ起こし、取消は下書きの破棄か逆仕訳に分ける。交付と月計両方からの自動起票の設定を拒否する。 [試験](../apps/web/src/routes/accounting.revenue-schedules.d1.test.ts)
