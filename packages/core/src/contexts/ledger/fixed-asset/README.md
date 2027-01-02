# 固定資産と償却

会計上の固定資産の台帳、期間の償却の記録、除却と売却を所有する。仕訳の正本は仕訳と帳簿にあり、ここでは下書きの材料だけを作る。税務上の判断（耐用年数、処理の区分、特例を使うか）は導入先が行う。

## 版と記録

- `fixed_asset_revisions` に資産の版を追記する。登録の下書き（drafted）、登録（registered）、訂正の申請（correction_requested）と訂正（corrected）、除却と売却の申請（disposal_requested）と記録（disposed）、申請の取り下げ（withdrawn）を `change` で区別し、状態（`status`）、承認を待つ申請（`pending`）、最後に申請か直接の記録をした人（`requested_by`）、今の内容を有効にした版（`basis`）、当てた規則の版（`rule_version`）、備忘価額（`residual_yen`）、除却の結果（`disposal_result`）をドメインが導いて版に持つ。
- `fixed_asset_run_revisions` に期間の償却の記録を一度だけの版で追記する。資産ごとの行、合計、仕訳の下書きの日付と識別子、上限を超えて残った資産があるかを持つ。
- `fixed_asset_depreciations` は償却の記録と除却の記録の版からtriggerが導く。資産と月が主キーで、前の記録の次の月から始まり、償却累計額が前の記録に足した額と一致し、資産の最新の版が使用中であることをtriggerが確かめる。直接は書かない。
- 状態の遷移、内容の固定、償却を記録した後の取得日、供用の日、方法、期首の状態の固定は、ドメインとtriggerの両方で確かめる。更新と削除もtriggerが拒否する。償却を記録した後の取得価額が、償却累計額に備忘価額を足した額より低くならないことは、ドメインだけが確かめる。

## 規則の版と計算

- `domain/values` の `small-asset-rule-version.value.ts`、`sme-asset-rule-version.value.ts`、`depreciation-rule-version.value.ts` が、少額の資産と一括償却資産の上限、中小企業者等の特例の上限と期限、定額法と200%定率法の備忘価額と率を、施行日と終わりの日、根拠、出典、確認日を持つ版で持つ。`fixed-asset-rule.value.ts` が取得日で版を選び、期限を過ぎて次の版が無ければ当てない。`confirmed` が false の版は、条文か公的な一次資料で確かめていない。2022年4月1日以後の版は、内容の `non_core_lending` が true の資産（貸付け（主要な事業として行われるものを除く。）の用に供したもの）を少額の資産、一括償却資産、特例にせず `fixed_asset_lending_excluded` を返す。あたるかは導入先が判断する。
- 耐用年数の表は持たない。利用者が判定した年数を受け取り、定額法の率は耐用年数から導き、200%定率法は耐用年数省令の別表第十から写した2年から100年の率を当てる。
- `domain/values/depreciable-asset.value.ts` がデータベースを使わずに計算する。事業年度は仕訳と帳簿の年度と同じく月の初日から月の末日までの1か月から12か月で、供用した年度は月割り、年度の中では月の数で按分した累計から記録した額を引く。1円未満は切り捨て、金額はBigIntで計算する。
- 一括償却資産は除却しても3年の損金の算入を続け、売却額を益にする。少額の資産と特例の資産は供用の月に全額を損金にする。特例の事業年度の上限は、記録済みの合計と合わせて保存の時の合計でも確かめる。

## 承認

ドメインが申請の本文（`domain/entities/fixed-asset.entity.ts` の `approvalPayload`）を作り、`application/record-fixed-asset` がSystemの `workflow/domain/values/approved-submission.value` で承認を読む。ドメインは、申請の版を記録した人以外が承認したことを確かめる。取得価額が基準以上の登録、償却の計算に依る項目を変える訂正で前か後の取得価額が基準以上のもの、すべての除却と売却が対象。手続きは `FIXED_ASSET_APPROVAL_PROCEDURE`、基準は `FIXED_ASSET_APPROVAL_THRESHOLD_YEN` で、`apps/web/src/routes/accounting.fixed-assets.ts` が値として渡す。

## 他のcontextとの連携

締めた期間かは入口が仕訳の公開の照会で読んで渡し、保存と同時の確認と仕訳の下書きはRepositoryが仕訳の公開操作を呼ぶ。

- 締めた期間は `ledger/journal` の `interface/queries/read-journal-date-closure` で読み、締めていれば `fixed_asset_period_closed` で断る。確かめた後に締めた場合に備え、repositoryが保存のバッチの中でも同じ条件を確かめる。
- 仕訳の下書きは役割（減価償却費、減価償却累計額、資産、売却額、益、損）ごとの行を `domain/services/fixed-asset-journal.service.ts` が `FIXED_ASSET_JOURNAL_ACCOUNTS` の勘定科目に置き換え、repositoryが `journal-drafts` で版の追記と同じバッチに保存する。
- 組織の単位はCompanyの版をrouteが読み、今日あるかを `isOrganizationUnitActive` として渡す。

## 読み取り

- 償却の記録と予定は `interface/queries/read-fixed-asset-schedule.ts`。予定は保存しない。
- 償却資産の申告の材料は `interface/queries/read-property-tax-assets.ts`。1月1日に持っていた資産を所在の市町村ごとに並べ、評価額の計算と申告はしない。

## 検証

規則の版、償却の計算、版の遷移と承認、期間の償却の行は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、承認、冪等性、締めた期間、仕訳の下書き、triggerは `apps/web/src/routes/accounting.fixed-assets.d1.test.ts` でローカルD1に対して確かめる。
