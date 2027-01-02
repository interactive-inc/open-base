# 業務の受入条件

対象は日本で受託、物販、購買を行う中小企業。既存の[業務体系](company-operations.md)に沿い、次の担当者が記録を使えることを確認する。業種ごとの許認可、行政への提出、決済、給与計算と帳票の発行は導入先が担う。

## 開発と判定の順序

- 各業務で誰が何を確定するかを決める。異動・委任失効で閲覧や判断が止まり、確定済みの記録は後から検証できることを先に確かめる。
- 契約額、引当数、分割払い、請求、月別の売上について、再送や同時操作でも二重に進めない処理を実装する。一部の書き込みが失敗した場合は残高、版と再実行結果を照合する。
- 同じ会社で[一年の取引](business-year.md#検証の単位)を帳簿まで通す。記録を訂正した場合や未決の支払いがある場合は担当者がその理由を追えることを確かめる。復旧の試験には[別の保存先](recovery.md)を使う。
- 開発時は `vp run check`、`vp run test` の順に実行する。下の各項目に対応する試験が全て成功し、対象期間の金額、数量、失効、非開示、再送と履歴に説明できない差がないことがこの範囲の合格条件。未実行・失敗は合格に数えない。
- 導入時は実際に使う設定で権限表、部署異動、締め承認者の代行、所在不明品の扱い、旧データの補完、バックアップの復旧演習を確認する。担当者と実施日、対象の版、残件の処置を導入先が記録する。運用確認と法令の適用判断は上記の試験だけで完了しない。

## 業務別に確認すること

ここで参照する試験だけを先に実行するには、リポジトリ直下で `pnpm --dir apps/web run test:operations` を使う。同じ試験を複数の業務が参照しても実行は一度。業務体系との見出しのずれ、参照漏れ、試験ファイルの欠落も検出する。

### 方針と経営判断

事務局が会議時点の任期、議案、出席、署名を確認し、決議と議事録を確定する。役員が替わっても当時の票数は変わらず、訂正は旧版を残す。

[governance.meetings](../apps/web/src/routes/governance.meetings.d1.test.ts) · [governance.shareholders](../apps/web/src/routes/governance.shareholders.d1.test.ts)

### 本人と権限の確認

異動時に旧部署から得た権限を失い、新しい所属を反映する。人に直接付けたロールは別に点検する。委任範囲外の操作を許さない。

[group-roles](../apps/web/tests/company/group-roles.integration.d1.test.ts) · [delegations](../apps/web/tests/system/delegations.integration.d1.test.ts)

### 申請と運用

申請者、判断者、代理と判断対象の版を識別する。取り消した委任を使えず、開示記録を残せない場合に結果を返さない。

[company-procedure-delegation-decision](../apps/web/tests/company/company-procedure-delegation-decision.integration.d1.test.ts) · [system-audit-disclosure](../apps/web/tests/system/system-audit-disclosure.integration.d1.test.ts)

### 採用から退職

同一人物の採用、入社、異動、退職、再雇用を通す。二回目の雇用に旧部署の権限や以前の代理を持ち越さない。退職後も未返却の物と停止・解除漏れを担当者が確認できる。

[employee-year](../apps/web/tests/company/employee-year.integration.d1.test.ts) · [company.employee-lifecycle.offboarding](../apps/web/src/routes/company.employee-lifecycle.offboarding.d1.test.ts) · [talent.recruitments](../apps/web/src/routes/talent.recruitments.d1.test.ts)

### 働く日の管理

他人の打刻や二重出勤を拒む。承認後の訂正と休暇の消化元・繰越・失効を照らす。工数を出勤の代用にしない。

[attendance.shifts](../apps/web/src/routes/attendance.shifts.d1.test.ts) · [attendance.leave.grants](../apps/web/src/routes/attendance.leave.grants.d1.test.ts) · [attendance.totals](../apps/web/src/routes/attendance.totals.d1.test.ts)

### 育成と職場の改善

点数と承認した版を照合する。委任を取り消した判断者に、一覧や過去の申請番号から評価内容を開示しない。

[review-lifecycle](../apps/web/tests/talent/review-lifecycle.integration.d1.test.ts) · [review-authorization](../apps/web/tests/talent/review-authorization.integration.d1.test.ts)

### 取引開始と与信

取引先の閲覧だけで口座や調査結果を開示しない。与信は本人と異なる人が承認した版とその有効期間に従う。

[external.bank-accounts](../apps/web/src/routes/external.bank-accounts.d1.test.ts) · [external.screenings](../apps/web/src/routes/external.screenings.d1.test.ts) · [external.credit-limits](../apps/web/src/routes/external.credit-limits.d1.test.ts)

### 引き合いから見積

リードから取引先と商談を作る。同じ依頼の再送で相手が増えず、その商談に見積の明細と値引きを固定する。

[marketing.leads.$lead.conversion](../apps/web/src/routes/marketing.leads.$lead.conversion.d1.test.ts) · [long-quotation](../apps/web/tests/accounting/long-quotation.d1.test.ts)

### 契約から納品

契約・署名の版と受注の数量を照らす。担当から外すと過去の工数・工程・添付も読めない。責任者が退職したら、再認証した管理者が後任へ引き継げる。

[commerce.signatures](../apps/web/src/routes/commerce.signatures.d1.test.ts) · [commerce.orders](../apps/web/src/routes/commerce.orders.d1.test.ts) · [work.projects](../apps/web/src/routes/work.projects.d1.test.ts) · [work.plans](../apps/web/src/routes/work.plans.d1.test.ts) · [knowledge.files](../apps/web/src/routes/knowledge.files.d1.test.ts)

### 請求と回収

同じ明細を重ねて請求できない。入金の再送、部分消込、返金や取消を経ても、基準日ごとの売掛残を説明できる。

[accounting.invoices](../apps/web/src/routes/accounting.invoices.d1.test.ts) · [long-quotation](../apps/web/tests/accounting/long-quotation.d1.test.ts)

### 購買と立替精算

総額百万円の契約に別々の六十万円を同時発注しても、二件とも承認を省略できない。検収、支払承認と実績、未払金を照らし、退職後の経費は権限を持つ担当者が精算する。

[commerce.purchases](../apps/web/src/routes/commerce.purchases.d1.test.ts) · [purchase-payment](../apps/web/tests/accounting/purchase-payment.d1.test.ts) · [accounting.payment-requests](../apps/web/src/routes/accounting.payment-requests.d1.test.ts) · [accounting.expenses](../apps/web/src/routes/accounting.expenses.d1.test.ts)

### 月次と年度の確定

決算振替の前後で当月の収益を二重に数えない。全月を締め、年度末の資産・負債・純資産、翌期首の売掛と翌期の消込を照らす。業種の違う三社の一年は、[[lifecycles|段階の表]]に沿って通す。

[production-studio](../apps/web/tests/simulation/production-studio.d1.test.ts) · [wholesaler](../apps/web/tests/simulation/wholesaler.d1.test.ts) · [subscription-office](../apps/web/tests/simulation/subscription-office.d1.test.ts) · [accounting.revenue-schedules](../apps/web/src/routes/accounting.revenue-schedules.d1.test.ts) · [accounting.journals](../apps/web/src/routes/accounting.journals.d1.test.ts) · [long-quotation](../apps/web/tests/accounting/long-quotation.d1.test.ts)

### 採算と人件費の確認

発注、検収、支払、経費、工数が案件の利益に一度ずつ入る。単価の無い工数や外貨があれば利益を出さず、理由を示す。限定した案件の採算と、ほかの人の給与の結果は読めない。

[cost-allocations](../apps/web/tests/accounting/cost-allocations.d1.test.ts) · [profitability](../apps/web/tests/accounting/profitability.d1.test.ts) · [accounting.payroll](../apps/web/src/routes/accounting.payroll.d1.test.ts)

### 資金の確認

残高の差から書き漏れの額が分かる。払った支払依頼は見通しから消え、同じ依頼に承認した額を超えて書けない。残高が無ければ額を出さず、数えていないものを必ず返す。

[accounting.cash](../apps/web/src/routes/accounting.cash.d1.test.ts)

### 利用者の支援

問い合わせと社内の改善報告を分ける。担当者、相手、返信、開示可能な記録の範囲を確認する。

[support.inquiries](../apps/web/src/routes/support.inquiries.d1.test.ts) · [support.feedback](../apps/web/src/routes/support.feedback.d1.test.ts)

### 施設と機材の管理

現物の貸与、返却、点検と利用枠の回収を確認する。販売用の在庫は別に扱い、引当競合、期限超過、出荷指示後の受注取消、個体ごとの残数を照合する。

[asset.equipment](../apps/web/src/routes/asset.equipment.d1.test.ts) · [asset.licenses](../apps/web/src/routes/asset.licenses.d1.test.ts) · [commerce.inventory](../apps/web/src/routes/commerce.inventory.d1.test.ts)

### 情報の保護と対応

本人請求と事件の記録を扱う。通報の担当から外れた人に内容を返さない。復旧後の停止済みアカウントや破棄済みの鍵の復活を見逃さない。

[compliance.privacy-requests](../apps/web/src/routes/compliance.privacy-requests.d1.test.ts) · [compliance.incidents](../apps/web/src/routes/compliance.incidents.d1.test.ts) · [compliance.whistleblowing-exclusions](../apps/web/src/routes/compliance.whistleblowing-exclusions.d1.test.ts) · [verify-restoration](../scripts/web/verify-restoration.test.ts) · [attachment-erasure-ledger](../scripts/web/attachment-erasure-ledger.d1.test.ts)

### 社内共有と現場の工夫

添付や過去の文書は現在の公開条件を守る。告知の受け手と確認状況を保存し、再通知の対象を絞る。

[knowledge.files](../apps/web/src/routes/knowledge.files.d1.test.ts) · [knowledge.documents](../apps/web/src/routes/knowledge.documents.d1.test.ts) · [knowledge.announcements](../apps/web/src/routes/knowledge.announcements.d1.test.ts)

## 国内の制度と運用の判断

法令の適用は事業の種類、規模、取引内容、施行日などで変わる。導入先は[法令ごとの整理](references/laws/index.md)と原文を照合し、自社に必要な保存期間、帳票、届出と手順を決める。下記は受入条件を選んだ根拠であり、法令適合の認証を行うものではない。

- 採用では[厚生労働省の選考基準](https://kouseisaiyou.mhlw.go.jp/basic)に照らして職務に必要な情報に絞る。勤怠では[労働時間の把握](https://www.check-roudou.mhlw.go.jp/qa/roudousya/roudoujikan/q5.html)に沿って、打刻、訂正と承認を追えるようにする。実態との乖離は管理者が調査する。
- 退職時は[労働基準法第22条](https://www.mhlw.go.jp/web/t_doc?dataId=73022000&dataType=0&pageNo=1)の請求された事項に限る証明と、[資格喪失の手続き](https://www.nenkin.go.jp/service/kounen/tekiyo/hihokensha1/20150407-02.html)を担当者が扱う。アカウント停止、代理の確認と物品の返却を点検しただけで、証明や届出まで完了した扱いにしない。
- [個人情報保護委員会の通則編](https://www.ppc.go.jp/personalinfo/legal/guidelines_tsusoku/)のアクセス制御と[消費者庁の公益通報ハンドブック](https://www.caa.go.jp/policies/policy/consumer_partnerships/whisleblower_protection_system/overview/assets/consumer_partnerships_cms205_260630_01.pdf)を参照し、現在の担当範囲で情報を開示する。元担当者による過去版や添付の参照も試験する。案件の担当者を指定する方式は基盤の設計判断。
- 発注時は[取適法の委託事業者の義務](https://www.jftc.go.jp/toriteki/toritekigaiyo/oyagimu.html)、[特定受託事業者との取引](https://www.jftc.go.jp/freelancelaw_2026/)と[製造委託等の支払告示](https://www.jftc.go.jp/dk/guideline/shiharai.html)の対象、例外、施行日を別々に確認する。取適法の対象では受領から原則60日以内のできる限り短い期間に期日を定めるため、検収や承認の遅れで起算点を後ろへ動かさない。契約上限までの承認省略は会社が採否を決める。
- [国税庁の電子取引に関する一問一答](https://www.nta.go.jp/law/joho-zeikaishaku/sonota/jirei/r0807denshi/02.htm)の検索要件、特に問57・58を参照し、取引日、取引先と金額から署名記録を探せるようにする。金額の定めがない場合と登録漏れを区別する。元の電子取引データの保存、表示、提出への対応と検索要件の緩和の適否は導入先で確認する。
- [適格請求書の記載を誤った場合の取扱い](https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/pdf/qa/33.pdf)に照らし、元の交付と訂正をたどれることを確認する。[中小企業庁の会計に関する説明](https://www.chusho.meti.go.jp/zaimu/youryou/about/QandA.html)を踏まえ、採用する会計方針は導入先が選ぶ。売上の照合結果だけをもとに仕訳や税額を自動修正しない。
- 在庫の追跡は[農林水産省の入出荷とロットの対応例](https://www.maff.go.jp/j/syouan/seisaku/trace/pdf/manual-souron3.pdf)を参考にする。製造番号の重複、期限切れや二重の引当を防ぐ扱いは共通機能として選んだ。品目別の規制や回収判断は導入先で扱う。
- [中小企業庁の目標復旧時間の考え方](https://www.chusho.meti.go.jp/bcp/contents/level_b/bcpgl_03b_1_1_3.html)と[中小企業の情報セキュリティ対策ガイドライン](https://www.ipa.go.jp/security/guide/sme/ug65p90000019cbk-att/sme_guideline_v4.0.pdf)を参照する。演習ごとに許容する欠落時間と停止時間を決め、復元できた範囲と照らす。
