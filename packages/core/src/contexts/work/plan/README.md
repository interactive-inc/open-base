# 工程と依存

案件の工程と節目、工程どうしの依存、当初の予定、担当者の日々の作業報告の版を所有する。案件の正本、工数、勤務時間は持たない。

案件を消すときは、`interface/queries/require-project-unreferenced` の文を案件の削除と同じバッチに並べる。どの工程と作業報告の版もその案件を指していなければ通す。

## 置き場所

案件（`work/project`）とは別のcontextにする。案件は担当者が受託の範囲と工数の予実を確定し、工程は計画を立てる人と各工程の担当者が、案件の版とは別の時点で予定と依存を確定する。工程の版を案件の版に含めると、予定を一つ動かすたびに案件の版が増え、工数の記録と工程の変更が同じ競合の単位になる。案件からは状態だけを読み、案件の版を書き換えない。

## 版と記録

- `plan_phase_revisions` に工程と節目の版を追記する。登録（register）、変更（revise）、取消（cancel）を `action` で区別する。案件、親、種類、段（`depth`）は版を足しても変えず、取り消した工程には版を足さない。
- `plan_report_revisions` に作業報告の版を追記する。記録（record）、訂正（correct）、取消（void）を区別し、案件、報告した人（`reporter_id`）、報告の日を版を足しても変えない。訂正は報告を同じ案件の別の工程へ移せ、移す先には記録と同じく担当と同じ日の重複を確かめる。取消は工程を変えない。
- 版の更新はtriggerが拒否する。工程と作業報告は改善のための記録なので、全ての版ごと消せる（[判断の記録](../../../../../../.docs/decisions/012-work-records-are-correctable.md)）。読んだ最新の版を同じバッチで確かめる。ログは残さない（[判断の記録](../../../../../../.docs/decisions/015-work-records-leave-no-log.md)）。

## 削除

- 工程は `application/delete-plan-phase`、作業報告は `application/delete-plan-report` が消す。工程は工程の管理の権限で、作業報告は作業報告の記録の権限で消し、他の人の報告も消せる。完了か取消になった案件の記録も消せる。
- 子の工程（取り消したものも含む）、最新の版で前に置く工程、最新の版で指す作業報告が残る工程は消さず、`plan_phase_has_children`、`plan_phase_has_dependents`、`plan_phase_has_reports` を返す。まとめて消さないのは、一つの操作で他の人の報告まで消えないようにするため。判定は `domain/services/plan-phase-deletion.service` が持ち、`plan_phase_no_delete` のtriggerも同じ条件で拒否する。
- 作業報告の古い版は、移す前の工程を指したまま残る。参照の判定には最新の版だけを使う。

## 依存の循環

- `domain/services/plan-dependency-cycle.service` が、変える工程の前の工程から依存をたどって自分に戻れるかを判定する。取り消した工程の依存もたどる。
- `plan_phase_cycle` のtriggerが、同じ条件を再帰の問い合わせで確かめる。保存はD1のバッチの中で順に実行されるので、二つの保存が同時に循環の無い図を読んでも、後の保存をtriggerが取り消す。applicationは競合の後に図を読み直し、循環なら `plan_dependency_cycle` を返す。
- 新しく前に置く工程が同じ案件の有効な工程であること、親が同じ案件の有効な工程で段が一つ深いこと、子の残る工程の取消と上限を超える工程はドメインとtriggerの両方で拒否する。

## 他のcontextとの連携

業務context同士は直接依存せず、合成側（`apps/web/src/api/http/work/plan-references.ts`）が案件とCompanyの公開操作を呼ぶ。applicationは `PlanPhaseReferences` と `PlanReportReferences` で受け取る。

- 案件の状態は `work/project` の `interface/queries/read-open-project` で先に読み、`interface/queries/require-open-project` の文を工程と作業報告の保存と同じバッチに並べる。案件の最新の版が予定か進行中でなければ全体を取り消す。
- 担当者の在籍はCompanyの `open-company-employee-directory` で今日の状態を読む。

## 検証

版の遷移と削除の判定は `domain` の隣の単体試験、確かめる順序と並べる文は `application` の型付きの偽物で、締めた案件、依存の循環と同時の追加、作業報告の担当と重複と移動、削除、権限、triggerは `apps/web/src/routes/work.plans.d1.test.ts` でローカルD1に対して確かめる。
