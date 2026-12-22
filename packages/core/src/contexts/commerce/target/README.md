# 営業目標と予測

期間ごとの営業目標、段階ごとの確度、見込みの写しの版を所有する。商談と受注の正本は持たず、各業務の公開操作で読んだ値から達成の見通しを計算する。会計上の売上は持たない。

## 版と記録

- `target_revisions` に目標の版を追記する。登録（register）、変更（amend）、取消（cancel）を `action` で区別する。対象（会社全体、組織、担当者）、期間、受注額の目標、責任者、結び付ける会社目標、閲覧の範囲を持ち、登録した人（`created_by`）、対象、期間は版を足しても変えない。同じ対象と期間の有効な目標は一つだけで、triggerも二つ目を拒否する。
- `target_probability_revisions` に期間の確度の版を追記する。定義（define）と改定（revise）を区別し、期間は変えない。一つの期間に一つだけで、一意の索引が二つ目を拒否する。
- `target_snapshot_revisions` に見込みの写しを一度だけ記録する。計算した見通しをそのまま持ち、写した目標の版が最新で有効なことをtriggerが確かめる。
- 金額は円の整数、確度は0から100の整数の百分率。更新はtriggerが拒否する。
- 目標、確度、写しは理由を省いて書け、全ての版ごと消せる（`application/delete-target`、`delete-target-probability`、`delete-target-snapshot`）。目標と写しは管理できる人だけが消せる。目標を消すときは、その目標の写しを同じバッチで先に消す。`0069_loosen_commerce_external_records.sql`のtriggerが、写しが指す目標と確度の削除を拒否する。

## 見通しの計算

- `domain/services/calculate-target-outlook.service` がデータベースを使わずに計算する。見込みは、成約予定日が期間に入り、確定した受注を持たない商談の金額に段階の確度を掛けて1円未満を切り捨てた額の合計。実績は、期間の日に確定した円の受注の合意した総額の合計。結果に目標と確度の識別子と版、時点、数えた商談と受注の版を残す。
- 商談と受注に担当が無いため、会社全体の目標だけを計算する。確度は目標と期間がちょうど一致するものを使う。
- `domain/services/compare-target-snapshot.service` は写しに残した見通しと今の実績を比べる。

## 閲覧と管理

- 閲覧の範囲は `domain/services/target-visibility.service` と `infrastructure/repositories/lib/target-scope-sql` が同じ条件で表す。登録した人、責任者、担当者の目標の本人、明示した閲覧者。範囲は最新の版で決め、一覧の問い合わせで絞る。
- 目標の変更と写しは、登録した人と今の責任者だけ。写しの保存には、目標が同じ版のまま管理できること、確度の版が変わらないこと、商談と受注の版が足されていないことを確かめる文を同じバッチに並べる。

## 他のcontextとの連携

業務context同士は直接依存せず、商談、受注、Company、会社目標への依存は合成側（`apps/web/src/api/http/commerce/target-references.ts`）が持つ。applicationは `TargetChecks` と `TargetSalesSource` で受け取る。

- 見込みは `commerce/opportunity` の `interface/queries/read-forecast-opportunities`、実績と受注した商談は `commerce/order` の `interface/queries/read-confirmed-order-totals` で読む。どちらも上限の件数を超えたことと、読んだ後に版が足されたらバッチを取り消す文を返す。受注を確定した時刻は、合成側が会社のタイムゾーンで日付に直す。
- 対象の組織はCompanyの `open-organization-units` で、担当者、責任者、閲覧者の在籍は `open-company-employee-directory` で今日の状態を読む。
- 会社目標は `goal/objective` の `interface/queries/require-visible-objective` の文を目標の保存と同じバッチに並べる（`apps/web/src/api/http/goal/objective-reference.ts`）。目標を消すときは、`interface/queries/require-objective-unreferenced-by-targets` の文を目標の削除と同じバッチに並べ、営業目標のどの版もその目標を指していなければ通す。
- 商談を消すときは、`interface/queries/require-opportunity-unreferenced-by-target-snapshots` が、写しのどの版も見込みか実績でその商談を数えていないことを確かめる文を返す。

## 検証

版の遷移、閲覧の範囲、見通しの計算と比較は `domain` の隣の単体試験、確かめる順序と並べる文は `application` の型付きの偽物で、閲覧と管理、確度の一意性、商談と受注からの見通し、写しの不変、公開操作の文、triggerは `apps/web/src/routes/commerce.targets.d1.test.ts` でローカルD1に対して確かめる。
