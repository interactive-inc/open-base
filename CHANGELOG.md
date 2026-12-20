# Changelog

このプロジェクトの変更履歴です。バージョンはリリース日の暦日（`vYYYY.MM.DD`）で表します。手順はREADMEの「リリース」を参照してください。

## 未リリース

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

- `@open-base/core` の版を、リリースの暦日をsemverとして有効にした `YYYY.MMDD.N` で付ける。手順はREADMEの「リリース」にある。coreは `noUncheckedIndexedAccess` でも型検査を通し、別のworkspaceへ丸ごと写して使える。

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
