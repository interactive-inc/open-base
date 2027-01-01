# クライアント案件

受託案件と案件工数を所有する。顧客と商品は不透明な参照IDとして保持する。Companyの従業員IDを参照し、Systemの操作権限を使う。工数は案件への時間配分を表す。勤怠、給与、請求、会計は対象外。

案件の版には顧客・商品の参照元と受注明細の割当、元になった商談の識別子、貢献する上位の目標の識別子と版を残す。顧客は `external/counterparty`、商品は `catalog/offering`、目標は `goal/objective`、受注は `commerce/order`、商談は `commerce/opportunity` の公開の照会を入口が読んで渡し、新しく足した参照だけを保存の前に確かめる。顧客か商品を外部の台帳で管理する配備では、入口（`apps/web/src/api/http/work/resolve-project-reference.ts`）が台帳に問い合わせる。割当を保存するときは受注明細の残数量を確かめる。割当を持つ案件は、取消を除くどの版を保存するときも、triggerが受注の最新の版を確かめる。取り消した受注に割当が残っていても案件を取り消せる。案件の変更規則は `ClientProjectEntity`、再送と参照検査の順序は `RecordClientProject`、保存時の競合検出はリポジトリが担当する。[配備設定と操作](../../../../../../.docs/features/work/client-project.md)

作業の区切り（`work_items`）は案件の版が持ち、工数の版が識別子で指す。`RecordClientProject` は、工数が新しく指すときだけ案件の最新の版を読んで開いているかを確かめ、案件から区切りを外すときは工数の最新の版が指していないかを確かめる。どちらも保存の前だけに確かめる（`.docs/decisions/016-check-with-if-before-save.md`）。区切りを外すのと同時に記録された工数は、外した区切りを指したまま残り、案件の全体の実績には入る。同じ識別子の区切りを案件に戻せば、区切りの実績にも入る。

公開範囲は案件の版の `member_employee_ids` と `owner_employee_id` が持つ。`HiddenProjectIdsSql` は、今の担当から外れている案件の識別子を返す。`0160_project_members.sql` の部分索引で限定された版を探して最新の版に絞る。案件、工数、工程、作業報告、付けたファイル、案件を元にした請求予定と売上計上の各版が同じ条件を使う。通常の操作に管理者の例外を設けない。退職後の移管だけは `HandOverClientProject` で前任と版を指定し、後任への変更と監査を同時に記録する。

一覧は、先に一ページの版を選んでから、残った案件の工数だけを足す。取引先、商談、案件、状態、作業日は版の索引、種類と従業員は記録の索引で引くので、どちらの表から読むかをリポジトリが決める。従業員と作業日の両方で絞るときは、その従業員の記録から読む。

他の業務が案件に記録を足すときは、`interface/queries/is-project-open` で最新の版が予定か進行中かを先に確かめる。いまは `work/plan` が使う。請求の予定と売上の計上の元にできるかは、`interface/queries/is-customer-project` が、相手の取引先の、取り消していない案件かで答える。最後の請求と計上は案件が終わった後になるので、完了した案件も真になる。受注の明細とそれを引き受けた案件に売上を二重に計上しないように、`read-order-line-projects` が明細を引き受けた案件を、`read-project-order-line` が案件の引き受けた明細を返す。引き受けた明細は最初の版から変えないので、最初の版だけを読む。

案件と工数は全ての版ごと消せる（`application/delete-client-project`）。工数は案件の公開範囲に含まれ、工数を記録する権限を持つ人なら消せる。ログは残さない（`.docs/decisions/015-work-records-leave-no-log.md`）。工数が指す案件は `project_no_revision_delete` のtriggerが、工程と作業報告、請求の予定、売上の計上が指す案件と、ファイルが付いた案件は、入口が `work/plan` の `interface/queries/is-project-referenced-by-plans`、`accounting/billing` の `is-project-referenced-by-billing-plans`、`accounting/revenue` の `is-project-referenced-by-revenue-schedules`、`knowledge/file` の `is-referenced-by-files` を呼び、ユースケースが `client_project_referenced` で断る。理由は省ける。

目標、商品・サービス、取引先、商談を消す入口は、`interface/queries` の `is-objective-referenced-by-projects`、`is-offering-referenced-by-projects`、`is-counterparty-referenced-by-projects`、`is-opportunity-referenced-by-projects` を先に呼び、案件の版が指していれば消さない。
