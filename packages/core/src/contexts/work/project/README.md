# クライアント案件

受託案件と案件工数を所有する。顧客と商品は不透明な参照IDとして保持する。Companyの従業員IDを参照し、Systemの操作権限を使う。工数は案件への時間配分を表す。勤怠、給与、請求、会計は対象外。

案件の版には顧客・商品の参照元と受注明細の割当、貢献する上位の目標の識別子と版を残す。参照先の選択と検査は Web が組み立てる。案件の変更規則は `ClientProjectEntity`、再送と参照検査の順序は `RecordClientProject`、保存時の競合検出はリポジトリが担当する。[配備設定と操作](../../../../../../.docs/features/work/client-project.md)

他の業務が案件に記録を足すときは、`interface/queries/read-open-project` で状態を読み、`interface/queries/require-open-project` の文を保存と同じバッチに並べる。案件の最新の版が予定か進行中でなければ取り消す。いまは `work/plan` が使う。

案件と工数は全ての版ごと消せる（`application/delete-client-project`）。工数は工数を記録する権限を持つ人なら誰でも消せる。ログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。工数が指す案件は `project_no_revision_delete` のtriggerが、工程と作業報告が指す案件は `work/plan` の `interface/queries/require-project-unreferenced` の文を削除と同じバッチに並べて断る（`apps/web/src/api/http/work/project-deletion-guards.ts`）。理由は省ける。

目標を消すときは、`interface/queries/require-objective-unreferenced-by-projects` の文を目標の削除と同じバッチに並べる。案件のどの版もその目標を指していなければ通す（`apps/web/src/routes/goal.objectives.$objective.ts`）。商品・サービスを消すときも同じく、`interface/queries/require-offering-unreferenced-by-projects` の文を削除と同じバッチに並べ、案件のどの版もその商品を指していなければ通す（`apps/web/src/api/http/catalog/offering-deletion-guards.ts`）。
