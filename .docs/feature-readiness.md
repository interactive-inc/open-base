# 機能ごとの残作業と受入例

2027年1月2日に main の `62fa71f28` を調べた結果。全75機能を主な対応ごとに整理した。各機能の当時の実装範囲を前提とし、今後の合格条件を提案する。実装状況の正本は[機能一覧](features/index.md)から開ける個別の仕様で管理する。

各項目の修正と試験、導入先で確認する範囲は[実装と検品の記録](implementation-review.md)を参照。

[調査結果と公的資料](readiness-review.md)と[勤怠の法令照合](attendance-compliance.md)に、実際の検証範囲と法令の適用条件を記載した。以下は P0 を該当業務の確定前、P1 を本格運用前、P2 を運用に応じた見直しとする。優先度の異なる複数の課題を持つ機能もある。

- [基盤修正](#基盤修正)。17機能で記録や集計を直すか、明示した保証との不一致を解消する。
- [要検証](#要検証)。12機能で影響範囲や境界条件を確かめる。不具合とは断定しない。
- [導入運用](#導入運用)。36機能で導入時に設定、分担、実証が必要になる。
- [拡張候補](#拡張候補)。10機能で現在の機能範囲を広げる場合の条件を示す。既存仕様の必須要件には含めない。
- [方針の確認](#方針の確認)。仕様に「要相談」が残る13機能。上の分類と重なる。

## 基盤修正

### 出退勤

P0 ・ [F301 出退勤](features/attendance/attendance-shifts.md) ・ [追加試験の対象](../packages/core/migrations/0022_attendance.sql#L90)

- 在籍中の本人、サーバー時刻、版付き訂正、重複防止、休憩控除を実装。
- 前日の退勤漏れの訂正中、翌朝の出勤を保存できない。打刻の原本を残し、未解決の重複は別途精査する。月計の競合とページ抜けも防ぐ。
- 受入例　前日分を訂正申請し、当日9時に出勤。承認が11時でも9時の記録が一度だけ残り、前日分との重複は確定しない。

### 休暇の届出と取得

P0 ・ [F303 休暇の届出と取得](features/attendance/leave.md) ・ [追加試験の対象](../packages/core/src/contexts/attendance/leave/infrastructure/repositories/leave-grant.repository.ts#L56)

- 取得と消化は別。付与、繰越、失効を計算する。
- 一覧取得中に新しい付与へ消化を移すと一時的に取得済みの1日が表示から抜けた。退職時の最終取得経路と法定年休の付与・実績の突合も必要。
- 受入例　付与Aの1日を新設のBへ移す途中、合計1日又は再読要求を返す。最終日終日休暇の取得と取消も理由・版付きで一度ずつ確定できる。

### 購買と外注

P0 ・ [F702 購買と外注](features/commerce/purchasing.md) ・ [入力と業務処理の確認箇所](../packages/core/src/contexts/commerce/purchase/domain/values/purchase-rule.value.ts#L116)

- 初回受領を起点に期日を検査するが、フリーランス法の対象判定に役員数の入力がない。
- 役員2人以上で従業員0人の発注法人を区別できず、2027年4月より前の委託で60日の上限が外れる場合がある。
- 受入例　2026年6月1日に資本金100万円・役員2人・従業員0人の法人から従業員なしの個人へ直接委託。6月30日受領予定で9月30日期日の確定を拒否する。

### 請求と入金

P0 ・ [F802 請求と入金](features/accounting/invoicing.md) ・ [追加試験の対象](../packages/core/src/contexts/accounting/invoice/infrastructure/adapters/invoice-tax.adapter.ts#L19)

- 明細ごとの取引日で税率を選ぶ一方、発行者の登録番号は交付日だけで取得する。
- 登録日をまたぐ同税率の明細を一括集計して交付でき、登録前と適格分の区別が付かない。取引日ごとに照合して分けるか、区別できなければ交付を止める。
- 受入例　2027年1月1日登録。前年12月31日と登録日に税抜1万円ずつ標準税率で売った場合、適格分を1万円・税額千円と区別し、全額を適格扱いしない。

### 経費精算

P0 ・ [F803 経費精算](features/accounting/expenses.md) ・ [追加試験の対象](../packages/core/src/contexts/accounting/expense/infrastructure/repositories/expense.repository.ts#L281)

- 取引先別の累計が下書き保存中に変わると拒否するが、合計対象は経費伝票の総額。
- 非課税分等まで仕入税額控除の経過措置の上限に算入する。遡及入力や取消後も後続分の過不足を検出し直す必要がある。
- 受入例　2027年4月開始の同一年度・同一未登録先で非課税1億円の後に対象仕入1万円を記録。必要書類があれば1万円は全て枠内で控除割合70％。逆順でも一致する。

### 会社と従業員台帳

P1 ・ [F101 会社と従業員台帳](features/company/workforce.md) ・ [入力と業務処理の確認箇所](../packages/core/src/contexts/attendance/shift/infrastructure/repositories/shift.repository.ts#L24)

- 会社台帳は移行元の非UUID従業員IDを受理する。
- 非UUID従業員は勤怠の絞り込みと休暇付与の入力で拒否され、勤務の再読でもUUIDが必要。識別子の扱いを統一する。労働者名簿に必要な項目は別管理分と突合する。
- 受入例　従業員IDがEMP-001の人とUUIDの人で出勤、退勤、履歴、月計、休暇付与が同じ結果になる。

### 個別面談

P1 ・ [F203 1対1の面談](features/talent/meetings.md) ・ [追加試験の対象](../apps/web/src/api/http/talent/meeting-input.ts#L17)

- 面談メモは当事者が共有し、作成者が訂正する。
- 文書上は拒否する個人番号形式の架空値を、共有メモに登録し、相手側からも読めた。
- 受入例　同じ試験値をAPIとMCPから新規・訂正で送り、保存されず、拒否応答・ログにも原文を残さない。

### 記名アンケート

P1 ・ [F204 記名アンケート](features/talent/surveys.md) ・ [追加試験の対象](../apps/web/src/api/http/talent/survey-response-input.ts#L13)

- 招待者の自由記述回答を受け付け、締切後の撤回も扱う。
- 文書上は拒否する個人番号形式の架空値を回答に登録・訂正でき、主催者が読めた。
- 受入例　複数回答の一つに架空の該当値を入れ、登録・訂正とも全体を拒否し、以前の回答に影響しない。

### 労働安全衛生の記録

P1 ・ [F311 労働安全衛生の記録](features/safety/occupational-health.md) ・ [試験コード](../apps/web/src/routes/safety.health.d1.test.ts#L269)

- 面接指導は勤務IDの本人一致を調べ、本人への労働時間通知日を任意で持つ。
- 勤務の対象期間・取消状態・版を照合しない。面接なしの長時間労働通知と産業医への提供は導入先が管理する。
- 受入例　3月の根拠に期間外または取消済みの勤務を指定すると拒否し、正しい勤務は後の訂正後も採用版を再現できる。

### 社外の連絡先

P1 ・ [F402 社外の連絡先](features/external/contacts.md) ・ [追加試験の対象](../packages/core/src/contexts/external/contact/infrastructure/repositories/contact.repository.ts#L164)

- 連絡先の登録で未来日のメール再同意を受理することをCoreで再現。名簿は同意日と拒否日の新旧を比較する。
- 拒否済みの宛先が翌日付の再同意で当日の名簿に復活する。宛先変更時にも旧同意を流用しない。
- 受入例　昨日拒否、明日同意を同一宛先に入力しても今日の名簿では除外を維持する。同日なら拒否を優先する。

### 取引先

P1 ・ [F401 取引先](features/external/customers.md) ・ [入力と業務処理の確認箇所](../apps/web/src/api/http/external/counterparty-input.ts#L44)

- 取引先の変更理由に問い合わせ機能の検査が検出する架空の12桁を入れ、入力スキーマとCoreが受理した。
- 機能文書の個人番号の検出・拒否が取引先の自由記述に及んでいない。
- 受入例　同じ試験値をAPIとMCPの理由欄に渡すと保存前に拒否し、入力値が履歴やログに残らない。正規の法人番号は別に扱う。

### リード

P1 ・ [F413 リード](features/marketing/leads.md) ・ [追加試験の対象](../packages/core/src/contexts/marketing/lead/infrastructure/repositories/lead.repository.ts#L183)

- リード登録も未来日の再同意を受理することをCoreで再現。名簿は同じアドレスの最新の同意・拒否を比較する。
- 翌日付の再同意が当日に有効扱いになる。連絡先への転記時も拒否を維持する。
- 受入例　拒否後の未来日の同意を登録しても、同一アドレスの別リードを含む当日の候補に復活せず、転記後も拒否が有効である。

### 作業依頼

P1 ・ [F501 作業依頼](features/work/tasks.md) ・ [実装読解](../apps/web/src/mcp/tools/tasks.ts#L122)

- 人の権限と再認証を求めるが、成果の承認・差し戻しのMCPツールは書き込みAPIを直接呼ぶ。
- 人の判断は専用画面に限るという全体規約と経路が一致しない。APIと旧名ツールも含めて統一する。
- 受入例　再認証済みでもMCPでは判断画面のURLだけを返す。責任者本人が画面から対象の成果を確認したときだけ一度確定する。

### AI業務実行台帳

P1 ・ [F503 AI業務実行台帳](features/work/work-execution.md) ・ [入力と業務処理の確認箇所](../apps/web/src/api/http/work/routine-run-input.ts#L20)

- 実行結果の要約に問い合わせ用の架空の12桁を入れ、入力スキーマとCoreが受理した。
- 文書上の個人番号検出と異なる。概要・定義・ログで検査する範囲と外部の実行環境の役割を分ける。
- 受入例　同じ試験値を要約に含めて人と機械の双方から記録し、拒否応答と履歴・ログに原文が残らないことを確認する。

### 消費税

P1 ・ [F804 消費税](features/accounting/consumption-tax.md) ・ [入力と業務処理の確認箇所](../packages/core/src/contexts/accounting/tax/domain/values/tax-rate-version.value.ts#L176)

- 飲食料品の2027年4月の税率切替と通販の提示日・申込日の検査がある。
- 通販の経過措置で販売条件の提示準備を完了した日を表せない。提示と準備完了を分け、日付の前後も検査する。
- 受入例　8％のカタログが2026年12月25日に印刷完了、翌年1月5日提示、3月1日申込、4月1日引渡し。他の適用条件を満たせば税抜1万円の税額は800円。

### 知識管理

P1 ・ [F603 知識管理](features/knowledge/knowledge.md) ・ [入力と業務処理の確認箇所](../apps/web/src/api/http/knowledge/document-input.ts#L21)

- 知識記事の本文に問い合わせ用の架空の12桁を入れ、入力スキーマとCoreが受理した。
- 文書で掲げる番号検出を実装し、カード画像の検査と外部AIへの送信制限をどこで担うか明示する。
- 受入例　本文の試験値は保存前に拒否し、ログにも出さない。検査できない添付を検査済みとして扱わない。

### スキル・資格・研修

P2 ・ [F202 スキル・資格・研修](features/talent/skills-and-training.md) ・ [入力と業務処理の確認箇所](../packages/core/src/contexts/talent/development/domain/entities/development.entity.ts#L60)

- 初回の研修修了時に登録日との前後関係と根拠を検査する。
- 修了後の訂正では登録日より前の日付を受理する。訂正でも有効な登録日を照合する。
- 受入例　12月10日登録、11日修了を9日に訂正すると拒否し、10日への訂正は受理する。

## 要検証

### 申請と承認

P1 ・ [F004 申請と承認](features/system/approvals.md) ・ [試験コード](../apps/web/src/routes/company.application-requests.$applicationRequest.d1.test.ts#L301)

- 同じ判断段階の競合は一度再試行し、承認を重複させない。
- 導入予定の合議手続きで再試行中の人事異動と代理取消を組み合わせて確認する。
- 受入例　二人の同時判断の再試行前に片方の判断資格を失効させ、失効した判断では確定しない。

### 運用監視

P1 ・ [F008 運用監視](features/system/observability.md) ・ [試験コード](../apps/web/src/api/error-response/handle-api-error.test.ts#L27)

- 例外本文や入力値を省き、障害の場所・原因を記録する試験がある。
- 個人番号に似た入力の抑制を、運用ログ・外部転送先・業務監査を通して確認する。
- 受入例　架空の番号を含む不正入力と障害を再現し、各保存先に原文が残らず要求番号で追える。

### 組織と判断資格

P1 ・ [F102 組織と判断資格](features/company/organization.md) ・ [試験コード](../apps/web/tests/company/company-assignment-resource-projection.integration.d1.test.ts#L518)

- 主務と兼務に別の上長を設定し、一方だけを終了できる。
- 兼務終了と上長交代の発効日をまたぐ未決申請を実際の責任規程で確認する。
- 受入例　兼務だけを終了すると、その関係に基づく判断はできず、主務の上長は資格を維持する。

### 社外の組織

P1 ・ [F409 社外の組織](features/external/external-organizations.md) ・ [試験コード](../apps/web/src/routes/external.organizations.d1.test.ts#L137)

- 社外組織に自社調査の資本金・人数を記録できる。発注には別に申告日・方法の欄がある。
- 調査値と相手の申告値が食い違うとき、判定の根拠を発注時点で再現できるか。
- 受入例　組織に30人、発注に相手申告100人を記録し、組織の人数を変えた後も当該発注から100人と申告根拠を取得できる。

### クライアント案件

P1 ・ [F502 クライアント案件](features/work/client-project.md) ・ [試験コード](../apps/web/src/routes/work.projects.d1.test.ts#L726)

- 責任者の退職後に限定案件を管理者が再認証して引き継ぐ受入試験がある。
- 担当交代後に工程・添付・請求予定・売上計上をまたいだ閲覧範囲が一致するか、一続きの業務で確認する。
- 受入例　限定案件の担当者を交代し、旧担当は関連明細と過去の添付を開けず、後任は必要な個別権限があれば開ける。

### 固定資産と償却

P1 ・ [F806 固定資産と償却](features/accounting/fixed-assets.md) ・ [実装読解](../packages/core/src/contexts/accounting/fixed-asset/domain/values/small-asset-rule-version.value.ts#L39)

- 少額・一括償却の1998年版は根拠確認フラグが偽のまま。
- 旧資産の移行時に適用開始の基準を確定する。1月1日に除却した資産の扱いも機能文書で未確認。
- 受入例　1998年4月をまたぐ事業年度と1月1日除却の例を確認済みの資料と照合し、根拠未確定のケースは担当者が識別できる。

### 株主名簿

P1 ・ [F902 株主名簿](features/governance/shareholder-register.md) ・ [実装読解](../packages/core/src/contexts/governance/shareholder/domain/entities/shareholder-register.entity.ts#L89)

- 持株と発行済み総数の一致を名簿の balanced で示す。
- 総数改定と異動登録が別操作で、間に障害が起き得る。名簿の確定前に差を特定し再開できることを確認する。
- 受入例　総数100株を120株に変えた直後に処理を止める。差20株を検出し、異動を再送しても一回だけ反映し120株に一致する。

### ピアボーナス

P2 ・ [F205 ピアボーナス](features/talent/recognition.md) ・ [実装読解](../packages/core/src/contexts/talent/recognition/domain/entities/recognition.entity.ts#L37)

- 同月100点の枠を競合時にも守り、取消は元の月に反映する。
- 協定世界時での月切替が社内規程と一致するかを確認する。
- 受入例　日本時間の月初8時59分は前月、9時は当月となり、前月分の取消で当月枠は増えない。

### 社外の所属

P2 ・ [F411 社外の所属](features/external/external-affiliations.md) ・ [試験コード](../apps/web/src/routes/external.affiliations.d1.test.ts#L282)

- 兼任と異動を区別し、開始・終了日が不明の所属も記録できる。
- 異動後の連絡先選択と過去の応対履歴の両方を照合する。
- 受入例　有効期間を重ねずに旧所属を終了し新所属を開始。新所属の開始日には旧所属へ連絡せず、過去の応対先には旧所属を表示できる。

### 商品・サービス

P2 ・ [F403 商品・サービス](features/catalog/offerings.md) ・ [実装読解](../apps/web/src/api/http/catalog/offering-input.ts#L5)

- 提供期間・価格表・価格期間の入力がある。商品標準入力に約款の周知日や返品特約の版の専用欄はない。
- 機能文書は約款・返品特約の版を保つとしている。保存先と取引からの参照方法を明示し、標準対応の説明を実態に合わせる。
- 受入例　販売後に商品説明と特約を変更しても、旧取引の提示条件と周知日を復元できる。導入先管理の場合はその分担を明記する。

### 予算と実績

P2 ・ [F805 予算と実績](features/accounting/budgets.md) ・ [試験コード](../apps/web/src/routes/accounting.budgets.d1.test.ts#L404)

- 部門の版を固定し、確定予算と締めた月の実績を比較する。
- 組織再編と締め解除と補正が重なる場合に、比較の根拠が実際の社内集計と一致するか確認する。
- 受入例　旧部署で実績10万円を計上し、再編後に2万円を訂正。再締め後も元の部署に12万円を計上し、補正未承認なら予算は旧版を使う。

### 施設予約

P2 ・ [F602 施設予約](features/asset/facility-bookings.md) ・ [試験コード](../apps/web/src/routes/asset.equipment.d1.test.ts#L108)

- 同じ施設の重複予約を拒否し、終了と開始が同時刻の予約を受理する。
- 予約の付け替えと施設停止を同時に行った場合に、元の予約まで失われないか確認する。
- 受入例　予約先をAからBに変更する処理とBの停止を競合させる。停止が先ならAを保持し、変更が先ならBの停止を拒否する。

## 導入運用

### 認証とアカウント

P1 ・ [F001 認証とアカウント](features/system/identity.md) ・ [試験コード](../apps/web/src/routes/system.step-up-grants.d1.test.ts#L45)

- 選択した認証方式で本人確認し、直前の認証をアカウントと照合する。
- 各配備の認証方式で停止・回復時に古い端末を失効させる手順を検証する。
- 受入例　サインインしたままアカウントを停止し、古いブラウザーと端末からの次の操作が両方拒否される。

### ロールと権限

P1 ・ [F002 ロールと権限](features/system/roles-and-permissions.md) ・ [試験コード](../packages/core/src/contexts/system/authorization/interface/queries/authorize-delegated-role-change.d1.test.ts#L110)

- 委任によるロール変更は直接の管理権限、配る権限、再認証と委任を照合する。
- 実際の委任ルールで、取消と権限の付与が同時に走る場合を確認する。
- 受入例　委任の確認と割当保存の間に取消が確定したら割当が残らず、再送でも追加しない。

### AIの代理実行と例外権限

P1 ・ [F003 AIの代理実行と例外権限](features/system/ai-authority.md) ・ [試験コード](../apps/web/src/api/http/risk/control-operation.d1.test.ts#L449)

- 自律実行の対象と期限を指定できる。未設定時は中リスクの書き込みも権限次第で通る。
- 代理と自律で許す操作・期限を定め、自律実行を許さない構成では空の許可一覧を明示する。
- 受入例　同じ操作を空一覧・有効範囲内・期限直後で試し、範囲内だけ成功する。

### 監査と証跡

P1 ・ [F005 監査と証跡](features/system/audit.md) ・ [試験コード](../scripts/web/verify-restoration.test.ts#L16)

- 別の環境に復元した台帳・添付を独立した控えと照合する検査がある。
- 実際の保管先、鍵、停止・消去記録で復旧可能な期間と所要時間を実測する。
- 受入例　同数の行の差し替え、失効済み権限、破棄済み添付の復活を検出し、利用再開を止める。

### 通知と外部連携

P1 ・ [F006 通知と外部連携](features/system/notifications-and-integrations.md) ・ [試験コード](../apps/web/src/api/scheduled/send-notification-emails.d1.test.ts#L5)

- メール送信は同時起動と結果不明時の重複を防ぐ。
- 80時間超の本人通知を一般の新着通知だけに頼れない。算定・通知・未達確認と代替手段の担当を決める。
- 受入例　算定結果80時間ちょうどと80時間1分を区別する。後者に本人宛で時間数を伝え、未達が分かれば代替手段を記録する。

### 接続方式

P1 ・ [F007 接続方式](features/system/connection-profiles.md) ・ [試験コード](../apps/web/src/worker/gateway.d1.test.ts#L58)

- 通常接続と専用接続で宛先を区別し、HTTPとMCPを検査する。
- 導入先で選んだ入口、発行元、宛先、失効時の挙動を実際の構成で確認する。
- 受入例　通常資格と専用資格で許可した経路だけが使え、接続できても業務権限のない操作は拒否される。

### 危険度

P1 ・ [F009 危険度](features/system/risk-levels.md) ・ [試験コード](../apps/web/src/api/http/risk/control-operation.d1.test.ts#L495)

- 重大な変更を実行する前の独立保管を必須にできる。
- 独立保管は設定に依存する。保管先と必須設定、失敗時の連絡経路を確認する。
- 受入例　必須設定時に保管先を停止し、重大な変更が保存されず、復旧後の正常な依頼だけ確定する。

### 人事発令

P1 ・ [F103 人事発令](features/company/personnel.md) ・ [試験コード](../apps/web/src/routes/company.employee-lifecycle.offboarding.d1.test.ts#L8)

- 退職時にアカウント、ロール、委任、貸与品と利用枠の残りを照会できる。
- 社外サービスの停止、案件の引継ぎ、回収責任者と完了日の記録は別途必要。
- 受入例　貸与中はpending、対象台帳を止めた場合はunchecked。clearでも外部回収が残れば退職手続きは完了にしない。

### 採用

P1 ・ [F206 採用](features/talent/recruitment.md) ・ [試験コード](../apps/web/src/routes/talent.recruitments.d1.test.ts#L395)

- 応募書類の承認済み消去で鍵を破棄し、保全中の書類があれば全件残す。
- 採用後の応募資料の保管方針と人事への引渡し範囲を決める。
- 受入例　同じ候補者が複数応募した場合に、未了の応募があれば一括消去せず、引渡し先に選考メモを含めない。

### 安全運転管理者の業務

P1 ・ [F312 安全運転管理者の業務](features/safety/safe-driving.md) ・ [実装読解](../packages/core/src/contexts/safety/driving/infrastructure/repositories/driving-log.repository.ts#L65)

- 酒気帯び確認の不足は運転者、車両、前後の区分と暦日で抽出する。
- 同日内の時刻順序と検知器の有効性は管理者が確認する。
- 受入例　朝の運転後に当日の運転前確認だけがある例を用い、不足一覧が空でも管理者が時刻の不一致を識別する。

### 取引先の口座

P1 ・ [F415 取引先の口座](features/external/bank-accounts.md) ・ [試験コード](../apps/web/src/routes/external.bank-accounts.d1.test.ts#L138)

- 口座変更の理由と旧番号を履歴に残す。口座単体の変更承認は設けていない。
- 変更の真正性を既知の連絡経路で確認し、支払承認者が照合した口座版を特定する手順が必要。
- 受入例　支払申請後に口座を変更し、元の承認本文の番号と変更後の番号が異なれば、新しい番号を無確認で支払に使わない。

### 取引前の確認

P1 ・ [F417 取引前の確認](features/external/screenings.md) ・ [実装読解](../packages/core/src/contexts/external/screening/interface/queries/is-party-cleared.ts#L32)

- 最後の確認日に有効な結果が全件問題なしのときだけ、Coreの照会が真を返す。
- 期限と再確認の担当を決め、確認を取引開始条件にする導入先は受注・契約の入口に照会を組み込む。
- 受入例　同日の結果が割れた場合と最新の結果が失効した場合に、過去の問題なしを採用せず再確認に回す。

### キャンペーン

P1 ・ [F414 キャンペーン](features/marketing/campaigns.md) ・ [実装読解](../apps/web/src/api/http/marketing/read-member-refusals.ts#L21)

- 名簿の対象可否はリードと社外の人物で参照元が分かれている。
- 名簿の is_reachable だけでは送信可否を判断できない。送信直前に両台帳の拒否と送信根拠を宛先ごとに照合する。
- 受入例　リードに同意、人物側にその後の拒否がある同一アドレスを用意し、導入先がそのアドレスを配信対象から外す。

### 見積

P1 ・ [F405 見積](features/commerce/quotations.md) ・ [試験コード](../apps/web/src/routes/commerce.quotations.d1.test.ts#L269)

- 価格表、値引き理由、提示条件を承認対象に含め、提出時の差し替えを防ぐ。
- 提示した見積書と受取人・提出版の対応、再提示時の旧版の扱いを導入先で確かめる。
- 受入例　金額を変更して再提示し、相手に渡した旧版と新版をそれぞれ復元し、受注条件と照合できる。

### 契約

P1 ・ [F701 契約](features/commerce/contracts.md) ・ [試験コード](../apps/web/src/routes/commerce.contracts.d1.test.ts#L419)

- 改定・更新・解約の各版と、判断期限の範囲検索がある。
- 期限の通知と不在・退職時の引継ぎは導入先が担う。原本と改定版を結んでおく。
- 受入例　更新判断の直前に担当者が退職し、後任が期限内に原本と変更履歴を参照でき、通知の再送で対応が重複しない。

### 署名の記録

P1 ・ [F704 署名の記録](features/commerce/signatures.md) ・ [試験コード](../apps/web/src/routes/commerce.signatures.d1.test.ts#L616)

- 取引日・金額・取引先を検索でき、金額なしと検索項目の未入力を分ける。
- 署名の有効性確認、証明書の保管と検索項目の補完を担当者に割り当てる。
- 受入例　金額記載なし、金額0円、未入力の3件を区別し、補完後は権限者が当時の原本と検証資料を取り出せる。

### 問い合わせと対応履歴

P1 ・ [F408 問い合わせと対応履歴](features/support/inquiries.md) ・ [試験コード](../apps/web/src/routes/support.inquiries.d1.test.ts#L912)

- 保存期間を過ぎた終了案件と個人番号の混入時に、担当者の明示操作で消去できる。
- 保存日数が未設定の場合は期限による消去を行わない。期限後の点検役と証跡の保管方法が必要。
- 受入例　保存日数を設定し、終了直前・満了前・満了後を比較する。消去後は開示結果から本文が消え、操作記録が残る。

### 仕訳と帳簿

P1 ・ [F801 仕訳と帳簿](features/accounting/journals.md) ・ [試験コード](../apps/web/src/routes/accounting.journals.d1.test.ts#L899)

- 仕訳を日付、金額、取引先の組合せで検索でき、証憑を版からたどれる。
- 電子取引データの保存範囲、改ざん防止策、検索要件の適用・緩和、提示方法を実環境で確認する。
- 受入例　訂正を含む年度を復元し、採用した検索条件で対象取引を抽出して旧版・現行版と電子原本を提示できる。

### 株主総会、取締役会、監査役会

P1 ・ [F901 株主総会、取締役会、監査役会](features/governance/corporate-meetings.md) ・ [試験コード](../apps/web/src/routes/governance.meetings.d1.test.ts#L649)

- 議事録の訂正は新しい版とし、署名が必要なら再度署名を求める。
- 署名の作成・外部検証、決議省略時の議事録作成、長期保存からの原本復元を導入先で担保する。
- 受入例　取締役会議事録を訂正し、長期保管先から旧版・新版、各署名と当時の検証資料を別々に復元できる。

### 通報と相談の窓口

P1 ・ [F911 通報と相談の窓口](features/compliance/whistleblowing.md) ・ [試験コード](../apps/web/src/routes/compliance.whistleblowing-reports.d1.test.ts#L24)

- 匿名受付では送信者のアカウントや要求番号を通報に残さず、担当者への通知は翌日以降。
- 受付画面や配信側の記録も分離し、緊急時と全担当者が除外された場合の連絡手順を決める。
- 受入例　架空の匿名通報で本人を特定する値を別のログに残さず、担当者を全員除外した場合も代替担当者へ引き継げる。

### 事故と漏えいの記録

P1 ・ [F912 事故と漏えいの記録](features/compliance/incidents.md) ・ [試験コード](../apps/web/src/routes/compliance.incidents.d1.test.ts#L211)

- 確報の期限には追加閉庁日を設定でき、一覧と通知で同じ日を使う。
- 閉庁日の年次更新、担当者未指定時の代替担当、報告と本人通知の実施が必要。
- 受入例　追加閉庁日に当たる確報が次の開庁日に動き、担当者不在でも未報告件を別の担当が拾える。

### ソフトウェアの契約と割当

P1 ・ [F606 ソフトウェアの契約と割当](features/asset/licenses.md) ・ [試験コード](../apps/web/src/routes/asset.licenses.d1.test.ts#L160)

- 指定日に在籍していない利用者を抽出できるが、自動回収はしない。
- 休職時の扱い、契約担当者の承継、利用先での停止確認、記録の保管期間を決める。
- 受入例　退職日に未回収席を抽出し、利用先の停止記録と照合してから回収する。再送しても空きは一席だけ増える。

### 社用車

P1 ・ [F607 社用車](features/asset/vehicles.md) ・ [試験コード](../apps/web/src/routes/asset.vehicles.d1.test.ts#L121)

- 検査・保険の満了日と使用の本拠で抽出し、保有数を集計できる。
- 満了のみで車両の使用を自動停止しない。更新確認、運用上の使用停止、再開の担当を決める。
- 受入例　一つの保険だけが満了した車両を抽出し、運用担当が利用を止める。更新時も過去の運転日誌は当時の版を指す。

### 記録に付けるファイル

P1 ・ [F608 記録に付けるファイル](features/knowledge/files.md) ・ [試験コード](../apps/web/src/routes/knowledge.files.d1.test.ts#L517)

- 付け先の閲覧条件を過去版にも適用する。一般ファイルは全版を削除でき、添付本体の消去は別手続き。
- 保存が必要な契約・経費の原本を専用の業務に保管する。一般添付の受入検査と消去の手順も必要。
- 受入例　同一取引の一般資料を消しても契約・経費側の原本と当時の版を取得できる。消去対象は添付本体まで確認する。

### 社内告知

P1 ・ [F605 社内告知](features/knowledge/announcements.md) ・ [試験コード](../apps/web/src/routes/knowledge.announcements.d1.test.ts#L76)

- 掲載時点で対象者を固定し、確認記録と督促の履歴を持つ。
- 掲載後の入社・異動には別の周知が必要。告知と確認履歴の保存期間を決め、規程本体の周知記録と照合する。
- 受入例　掲載翌日に入社した人を追加周知の対象にし、規程の該当版を読めて確認できる。元の告知の対象者は変えない。

### 現場アプリ

P1 ・ [F604 現場アプリ](features/app/connected-apps.md) ・ [試験コード](../apps/web/src/worker/collection.d1.test.ts#L677)

- 外部保管の受領証消失時の再送と、監査記録の欠落検知の受入試験がある。
- 導入構成の保管期間・削除防止・障害通知・復旧時の照合を、隔離した環境で確かめる。
- 受入例　保管先を停止して外部保管必須の公開操作を試す。確定を拒否し、復旧して再送後に受領証と確定記録を一件ずつ照合できる。

### 役員等の任期

P2 ・ [F104 役員等の任期](features/company/officers.md) ・ [試験コード](../apps/web/src/routes/company.officers.d1.test.ts#L182)

- 在職中の役員の任期満了予定日を指定して抽出できる。
- 決議の有効性は照合しない。任期更新の担当者が選任・重任・退任の決議と突き合わせる。
- 受入例　満了予定日当日に候補へ載り、決議を照合して退任を記録すると候補から外れ、以前の版が読める。

### 休業日の暦

P2 ・ [F105 休業日の暦](features/company/company-calendar.md) ・ [試験コード](../apps/web/src/routes/company.calendars.d1.test.ts#L112)

- 年単位で休業日を管理し、暦の欠けた年を含む照会は拒否する。
- 翌年の暦と独自休業日を登録する。会社休業日と法定休日、行政の閉庁日は別に管理する。
- 受入例　年末年始をまたぐ照会は翌年の暦がなければ失敗し、登録後に会社の休業日を除いた日が返る。

### 社外の人物

P2 ・ [F410 社外の人物](features/external/external-people.md) ・ [試験コード](../apps/web/src/routes/external.people.registrations.d1.test.ts#L158)

- 同名の人を別々に登録でき、外部リンクで人物を照合する。
- 入社前の外部リンクは自動では消えない。既存の社外人物と新入社員が同一の場合の整理手順を決める。
- 受入例　入社前の人物のメールを社内アカウントに採用し、担当者が古い外部リンクを外せる。既存取引の人物IDは保持する。

### 商談

P2 ・ [F404 商談](features/commerce/sales-pipeline.md) ・ [試験コード](../apps/web/src/routes/commerce.opportunities.d1.test.ts#L19)

- 商談は受注・失注と再開を版で管理し、取消分を集計から外す。
- 商談の受注額と正式受注の合計は別々に更新できる。差額を誰が解消するか決める。
- 受入例　見込100万円の商談で80万円を受注し、減額分20万円を担当者が検出・訂正できる。

### 活動

P2 ・ [F412 活動](features/commerce/activities.md) ・ [試験コード](../apps/web/src/routes/commerce.activities.d1.test.ts#L66)

- 活動を記録・更新・削除でき、参照中の相手の削除を制限する。
- 活動の本文にだけ合意条件を残すと、活動の削除で失われる。正式な合意を残す先を決める。
- 受入例　打合せで決まった条件を見積の版へ移し、活動を削除しても条件と合意根拠が残る。

### 営業目標と予測

P2 ・ [F407 営業目標と予測](features/commerce/sales-targets.md) ・ [試験コード](../apps/web/src/routes/commerce.targets.d1.test.ts#L434)

- 組織目標の集計対象は照会日の部署階層で選び、見込みの写しも持てる。
- 異動後の再計算で旧部署の対象が変わる。期末の写しを残す時点と担当者を決める。
- 受入例　子部署を翌月に移管し、前月の写しで当時の額を再現し、新しい階層での再集計との差を説明できる。

### 工程と依存

P2 ・ [F504 工程と依存](features/work/project-plans.md) ・ [試験コード](../apps/web/src/routes/work.plans.d1.test.ts#L598)

- 締めた案件は工程と作業報告を追記できないが、権限があれば削除できる。
- 締め後に誤記が見つかった場合の扱いと、工程担当の退職前の引継ぎを決める。
- 受入例　完了直前に担当交代と報告訂正を実施し、締め後に誤記が見つかった場合も訂正の経緯を追える手順を示す。

### 請求の予定

P2 ・ [F807 請求の予定](features/accounting/billing-plans.md) ・ [試験コード](../apps/web/src/routes/accounting.invoices.d1.test.ts#L1652)

- 請求書の交付・取消と請求予定の当該回を一緒に更新する。
- 期日の通知、予定からは決まらない明細や税区分の確定、別途発行した分の消込手順が必要。
- 受入例　3回分のうち2回目だけを取り消し、期日順の未請求一覧にその回だけが戻り、再送でも重複しない。

### 会社目標と指標

P2 ・ [F505 会社目標と指標](features/goal/company-goals.md) ・ [試験コード](../apps/web/src/routes/goal.objectives.d1.test.ts#L110)

- 登録者・責任者・指定閲覧者を基準に、過去の版を含めて閲覧範囲を制御する。
- 責任者と登録者が共に退職する場合や組織を廃止する場合の承継を、在籍中に実施する。
- 受入例　両者の退職前に責任者と閲覧範囲を変更し、後任は指標を更新でき、外れた閲覧者は過去版も参照できない。

### 備品と施設

P2 ・ [F601 備品と施設](features/asset/assets.md) ・ [試験コード](../apps/web/src/routes/asset.equipment.d1.test.ts#L309)

- 点検結果で現物のない備品を抽出できる。点検結果だけでは貸与状態は変わらない。
- 現物不明の備品を再貸与しない手順と、過去日の点検を後から記録する際の確認を決める。
- 受入例　紛失後に古い点検結果を追記しても現物の再確認までは貸与せず、所在と対応者を棚卸しで説明できる。

## 拡張候補

### 勤務予定と残業申請

P1 ・ [F302 勤務予定と残業申請](features/attendance/attendance-schedules.md) ・ [追加試験の対象](../packages/core/src/contexts/attendance/schedule/interface/queries/read-overtime-month-totals.ts#L40)

- 勤務予定、残業申請、承認時間と実績は分かれている。
- 協定上限の判定は範囲外。事業場別の協定、個別制限、予定だけで無打刻の日を実績と照合する。
- 受入例　週6日各8時間、法定休日は別日とし、通常制の週超過8時間を識別。未申請でも記録し、無打刻日は休暇等と突合する。

### 受注

P1 ・ [F406 受注](features/commerce/orders.md) ・ [実装読解](../packages/core/src/contexts/commerce/order/application/record-order.ts#L129)

- 契約の識別子・版、顧客、通貨を確かめる。
- 受注額を契約枠に累積する制御は対象外。上限契約では請求前に超過を検出できる仕組みが必要。
- 受入例　100万円の契約に60万円ずつ2件を同時に受け、上限管理を選んだ場合は2件目を保留し、取消後に再判定できる。

### 在庫

P1 ・ [F703 在庫](features/commerce/inventory.md) ・ [実装読解](../packages/core/src/contexts/commerce/inventory/application/record-inventory-dispatch.ts#L69)

- ロットの引当と出庫時に在庫を守り、受注については確定状態を確認する。
- 受注明細ごとの品目・累計出荷数と残数を照合する入力がない。過剰出荷を防ぐ場合は直接出庫も対象にする。
- 受入例　在庫10個・受注3個で、引当経由2個と直接出庫2個が競合しても、受注に対する出荷累計を3個以内に保つ。

### 支払依頼

P1 ・ [F809 支払依頼](features/accounting/payment-requests.md) ・ [実装読解](../packages/core/src/contexts/accounting/payment-request/domain/services/payment-reconciliation.service.ts#L89)

- 承認後に購買の支払実績と照合し、各期日までの不足・遅れを示す。
- 購買側の期限と分割予定の不一致を承認前には警告しない。導入先では支払実行前に確認が要る。
- 受入例　購買の期日が月末で、分割2回目が翌月なら、承認前に対象購買・期日・不足額を提示して見直せる。

### 規程と労使協定

P1 ・ [F903 規程と労使協定](features/governance/regulations.md) ・ [実装読解](../packages/core/src/contexts/governance/regulation/interface/queries/read-effective-regulations.ts#L15)

- 日付に有効で周知済みの規程を照会でき、未周知版は分ける。
- 残業申請は36協定の版や上限を参照しない。導入先で事業場・対象者に適用した届出済みの協定と実績を照合する。
- 受入例　協定切替日前後の勤務を異なる版に結び、該当版が不明なら要確認にする。未承認残業でも実績打刻を妨げない。

### 個人情報の請求と提供記録

P1 ・ [F913 個人情報の請求と提供記録](features/compliance/privacy-requests.md) ・ [実装読解](../packages/core/src/contexts/safety/health/interface/operations/health-erasure.ts#L22)

- 本人請求で問い合わせの消去や従業員の消去申請を行い、保存・保全による拒否理由を記録する。
- 健康記録の期限後消去はCoreに操作があるが請求の入口には未接続。機能文書の説明を揃え、連動が必要なら対象を追加する。
- 受入例　期限内と満了後の健康記録が混在する請求で、前者は残し、後者は保全を確認して処理し、内訳だけを返す。

### 目標管理と評価

P2 ・ [F201 目標管理と評価](features/talent/performance-review.md) ・ [試験コード](../apps/web/tests/talent/review-authorization.integration.d1.test.ts#L286)

- 本人、評価者、全社閲覧者を区別し、評価票の履歴を保つ。
- 未作成者も含む提出率を内容の全社閲覧権限なしで見る仕組みは対象外。必要なら進捗だけの照会を追加する。
- 受入例　対象10人、作成8人、提出6人なら提出率60％を返し、個々の評価内容は開示しない。

### 与信の限度額

P2 ・ [F416 与信の限度額](features/external/credit-limits.md) ・ [試験コード](../apps/web/src/routes/external.credit-limits.d1.test.ts#L194)

- 取引先別・通貨別に承認された限度額を指定日で読める。
- 見直し期日が近い決定や期限を過ぎた決定の通知はない。与信額の失効とは分けて扱う。
- 受入例　見直し前日に担当者へ一度通知し、再送で重複させず、新しい決定の発効までは現決定の額を返す。

### 使う人の報告

P2 ・ [F418 使う人の報告](features/support/feedback.md) ・ [試験コード](../apps/web/src/routes/support.feedback.d1.test.ts#L190)

- 報告者は自分の報告の返信数と最終更新時刻を一覧で読める。
- 返信・終了・再開の通知はない。対応状況の見落としが課題なら追加を検討する。
- 受入例　回答・再開の各操作を再送しても本人向け通知は各一件に収まり、他人には報告内容を通知しない。

### 売上の計上

P2 ・ [F808 売上の計上](features/accounting/revenue-schedules.md) ・ [試験コード](../apps/web/src/routes/accounting.revenue-schedules.d1.test.ts#L516)

- 全社の月次売上を帳簿と比較し、通貨・税の混在や権限不足を一致扱いにしない。
- 月別計上からの仕訳下書きの自動作成はない。導入するなら月別に一意な出所と取消の対応を持たせる。
- 受入例　同じ案件を2か月に分けて計上し、再送時も仕訳案は月ごとに1件、片月の取消はその月だけに反映する。

## 方針の確認

「要相談」のうち、次の8件は各機能の「決めていないこと」を要約した。保存期間が「未定」なのは予算、規程と労使協定、ソフトウェアの契約と割当、社内告知の4件。

- [社内告知](features/knowledge/announcements.md)。異動・入社後の再周知、本文変更時の再確認、対象上限、保存期間。
- [予算と実績](features/accounting/budgets.md)。組織別の閲覧、未締め実績の表示、確定時の統制、保存期間。
- [ソフトウェアの契約と割当](features/asset/licenses.md)。休職時の扱い、担当交代、席数上限、保存期間。
- [規程と労使協定](features/governance/regulations.md)。施行と周知のずれ、上限の項目名、確定時の統制、保存起算日・期間。
- [営業目標と予測](features/commerce/sales-targets.md)。期限超過案件を含めるか、閲覧拡大、責任者交代、集計結果の保管。
- [工程と依存](features/work/project-plans.md)。階層・件数、親子依存、補助担当者、退職時の引継ぎと締め後の訂正。
- [会社目標と指標](features/goal/company-goals.md)。役員・監査者の閲覧、記録権限、上下の期間、責任者交代。
- [固定資産と償却](features/accounting/fixed-assets.md)。承認の金額基準、訂正・償却・閲覧の統制と旧制度の根拠。

次の5件は「要相談」の表示を踏まえ、今回の調査から確認する事項を提案した。

- [社用車](features/asset/vehicles.md)。満了の何日前に誰に知らせるか、使用停止と再開の判断者。
- [知識管理](features/knowledge/knowledge.md)。原資料の保存・削除条件、機微情報の検査、AIへの提供範囲。
- [労働安全衛生の記録](features/safety/occupational-health.md)。通知の担当、担当交代時の原本と消去、鍵の管理。
- [通報と相談の窓口](features/compliance/whistleblowing.md)。匿名性を損なわない運用、緊急時の代行、保存の見直し。
- [安全運転管理者の業務](features/safety/safe-driving.md)。本拠・対象車両の決定、日をまたぐ確認、検知器点検記録の保存。
