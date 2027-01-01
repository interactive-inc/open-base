# 営業目標と予測

期間ごとの営業目標と見込みの写しの版を所有する。商談と段階の確度の正本は持たず、商談の公開操作で読んだ値から達成の見通しを計算する。会計上の売上は持たない。

## 版と記録

- `target_revisions` に目標の版を追記する。登録（register）、変更（amend）、取消（cancel）を `action` で区別する。対象（会社全体、組織、担当者）、期間、受注額の目標、責任者、結び付ける会社目標、閲覧の範囲を持ち、登録した人（`created_by`）、対象、期間は版を足しても変えない。同じ対象と期間の有効な目標は一つだけで、triggerも二つ目を拒否する。
- `target_snapshot_revisions` に見込みの写しを一度だけ記録する。計算した見通しをそのまま持ち、写した目標の版が最新で有効なことをtriggerが確かめる。数えた商談の行を全て持つので大きくなる。一覧は行を除いて返し、比較は合計だけを読む（`domain/values/target-snapshot-totals.value`）。
- 金額は円の整数。更新はtriggerが拒否する。
- 目標と写しは理由を省いて書け、目標を閲覧できる人が全ての版ごと消せる（`application/delete-target`、`delete-target-snapshot`）。目標を消すときは、その目標の写しを同じバッチで先に消す。`0069_loosen_commerce_external_records.sql`のtriggerが、写しが指す目標の削除を拒否する。

## 見通しの計算

- `domain/services/calculate-target-outlook.service` がデータベースを使わずに計算する。実績は、受注の段階にいる商談の金額と進行中の商談の受注済みの額の合計。見込みは、進行中の商談の総額から受注済みの額を引いた残額に、段階の確度を掛けて1円未満を切り捨てた額の合計。結果に目標の識別子と版、時点、数えた商談の版、見込みに使った段階の名前と確度を残す。
- 会社全体、組織、担当者の目標を、同じ計算で出す。どの担当の商談を数えるかは `TargetEntity` の `opportunityAssignee` が決める。組織の目標は、対象の部署と、渡された今日の組織の木でその下にある全ての部署の商談を数える。数えた部署は写しに残さない。時点の日付の木を会社の台帳で読めば分かる。
- 件数では断らない。写しが一つの記録に入らないときだけ、台帳が `record_too_large` で断る。
- `TargetSnapshotTotalsValue` の `compareWith` は写しに残した見通しと今の実績を比べる。
- 実績を受注の台帳から数えていた頃の写しは、移行で受注を商談ごとの額にまとめた。実績の行の `opportunity_revision` と `close_on` が `null` になるのは、この写しだけ。

## 閲覧と管理

- 閲覧の範囲は `TargetEntity` の `isVisibleTo` と `infrastructure/adapters/target-scope.adapter` が同じ条件で表す。登録した人、責任者、担当者の目標の本人、明示した閲覧者。範囲は最新の版で決め、一覧の問い合わせで絞る。
- 目標の変更と写しは、登録した人と今の責任者だけ。写しは読んだ目標と商談の版を指す。読んだ後に目標の版が足されていれば、triggerが写しの保存を拒否する。

## 他のcontextとの連携

商談は `infrastructure/adapters/target-outlook.adapter` が公開の照会で読む。会社目標とCompanyの状態は入口（`apps/web/src/routes/commerce.targets.ts` と `apps/web/src/api/http/commerce/resolve-target-outlook-reader.ts`）が読み、真偽と識別子を `Props` で渡す。

- 見込みと実績に数える商談は、`commerce/opportunity` の `interface/queries/read-forecast-opportunities` が、期間と担当で絞り、段階の終わりの種類、最新の名前と確度とともに返す。担当はSQLで絞るので、一人分の見通しは、その人の商談だけを読む。商談を読む権限は入口が確かめる。
- 対象の組織と、見通しに使う組織の木はCompanyの `read-organization-units` で、担当者、責任者、閲覧者の在籍は 名簿の公開操作で今日の状態を読む。組織を読めなければ、部署を数え漏らさずに503で断る。
- 会社目標は `goal/objective` の `interface/queries/is-objective-visible` で、記録する人が閲覧できて有効なことを確かめる（`target_objective_unavailable`）。会社目標を消す入口には、営業目標のどれかの版がその目標を指しているかを `interface/queries/is-objective-referenced-by-targets` で答える。
- 商談を消す入口には、写しのどれかの版が見込みか実績でその商談を数えているかを `interface/queries/is-opportunity-referenced-by-target-snapshots` で答える。

## 検証

版の遷移、閲覧の範囲、数える部署、見通しの計算と比較は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、閲覧と管理、商談からの見通し、組織の木と会社の日付、写しの不変、triggerは `apps/web/src/routes/commerce.targets.d1.test.ts` でローカルD1に対して確かめる。件数の多い期間と大きな写しは `infrastructure` の隣、前の写しの移行は `apps/web/src/api/http/commerce/target-snapshots-migration.d1.test.ts` と `opportunity-stages-migration.d1.test.ts` で確かめる。
