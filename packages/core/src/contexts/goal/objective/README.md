# 会社目標と指標

会社と組織の期間ごとの目標、その達成を測る指標の定義と目標値、実績値の版と、目標の閲覧の範囲を所有する。個人の目標は `talent/review`、予算と会計上の実績は持たない。

## 版と記録

- `objective_revisions` に目標の版を追記する。登録（register）、変更（amend）、閉じる（close）、取り消す（cancel）を `action` で区別する。期間、担当の組織、責任者、上位の目標、閲覧の範囲を持ち、登録した人（`created_by`）と会社か組織かの区分（`level`）は版を足しても変えない。閉じた目標と取り消した目標には版を足さない。
- `objective_indicator_revisions` に指標の版を追記する。定義（define）、改定（revise）、廃止（retire）を区別し、測る目標は変えない。目標が有効な間だけ足せる。
- `objective_measurement_revisions` に実績値の版を追記する。記録（record）、訂正（correct）、取消（void）を区別し、記録した時点の指標の版（`indicator_revision`）と測る目標を版を足しても変えない。版ごとに記録した人（`recorded_by`）を持つ。
- 目標値と実績値は十進の文字列で持ち、小数部の桁数を指標の `scale` と一致させる。浮動小数点に変えて保存も比較もしない。
- 理由は省ける。書いたときは版に残す。
- 版の上書きはtriggerが拒否する。目標、指標、実績値は全ての版ごと消せる（`.docs/decisions/013-low-value-records-are-loose.md`）。削除は読んだ最新の版を前提にする。保存、閲覧、削除のログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。権限を持ち、目標の閲覧の範囲に入る人なら誰でも消せる。最新の版で上位に置く目標、指標、実績値が残る目標と、実績値が残る指標は、triggerも削除を拒否する。

## 閲覧と管理

- 閲覧の範囲は `domain/services/objective-visibility.service` と `infrastructure/repositories/lib/visible-objective-sql` が同じ条件で表す。登録した人、責任者、明示した閲覧者と、範囲に組織を含めたときの担当の組織を主務とする人。範囲は最新の版で決め、一覧の問い合わせで絞るので、範囲の外の人には過去の版、指標、実績値も返さない。
- 目標の変更と指標の書き込みは、登録した人と今の責任者だけ。指標と実績値の保存には、目標が有効で管理できるか閲覧できることを確かめる文を同じバッチに並べ、読んだ後に目標が閉じられたり範囲が変わったりすれば保存を取り消す。
- 目標と指標を消せるのは、目標の最新の版の登録した人と今の責任者。実績値を消せるのは、最新の版を記録した人と目標を管理できる人。閉じた目標、取り消した目標、廃止した指標、取り消した実績値も消せる。
- 上位の目標は、閲覧できる有効な目標の最新の版に限る。上位をたどった目標の版が保存まで変わらないことを同じバッチで確かめ、同時の付け替えでも循環を作らない。

## 他のcontextとの連携

目標の記録はCompanyの組織と従業員の公開操作を利用する。主務の組織は対象日の所属から取得し、閲覧範囲は目標のドメインで判定する。

- 担当の組織はCompanyの `open-organization-units` で今日の期間にあるか、責任者と新しく加えた閲覧者は `open-company-employee-directory` で今日在籍しているかを読む。読む人の主務の組織も同じ名簿で読む（`company/workforce/interface/operations/employee-directory.ts`）。
- 目標を消すときは、`work/project` と `commerce/target` の `interface/queries/require-objective-unreferenced-by-projects` と `interface/queries/require-objective-unreferenced-by-targets` の文を合成側が削除と同じバッチに並べ、どれかの版が目標を指していれば `objective_referenced` で断る。
- 他のcontextが上位の目標を参照するときは、`interface/queries/require-visible-objective` の文を参照する側の保存と同じバッチに並べる。指定の版があり、最新の版が有効で、参照する人が閲覧の範囲に入らなければ全体を取り消す。いまは `work/project` と `commerce/target` が使う（`apps/web/src/api/http/goal/objective-reference.ts`）。

## 検証

版の遷移と値の桁数は `domain` の隣の単体試験、確かめる順序と並べる文は `application` の型付きの偽物で、閲覧の範囲、定義の改定と当時の定義での読み取り、上位の目標の循環、権限、trigger、案件からの参照は `apps/web/src/routes/goal.objectives.d1.test.ts` でローカルD1に対して確かめる。
