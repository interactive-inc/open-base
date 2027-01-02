# 経費精算

従業員が立て替えた経費の申請、承認、取消と、払い戻した事実の版を所有する。記録と税額の照合までにとどめ、精算金の送金をしない。

## 版と導く表

`expense_revisions` に版を追記する。更新と削除はtriggerが拒否する。

- 証憑の版を足すと、triggerが `expense_receipts`（証憑の内容のハッシュごとに、使っている申請と版）を導く。直接は書かない。取り消した申請と取り下げた下書きの証憑はtriggerが外し、同じ証憑で申請し直せる。
- 申請した人と訂正の元の固定、承認した内容の固定、証憑を外さないこと、明細の合計、同じ証憑の二重の申請、本人による払い戻しの記録、訂正の結び付きは、ドメインとtriggerの両方で確かめる。triggerの拒否はrepositoryが、理由を `code` に持つ `ConflictError` に直して返す。
- 明細と証憑は一つのJSONの値で持ち、検索の条件は `json_each` で展開する。

## 承認

承認と取消は、ドメインが申請の本文（`domain/entities/expense.entity.ts` の `approvalPayload`）を作り、`application/record-expense` がSystemの `workflow/domain/values/approved-submission.value` で承認を読む。ドメインは本文と版が一致し、申請した人以外が承認したことを確かめる。承認の申請者は下書きの版を記録した人、取消の申請者は取り消す人。

## 他のcontextとの連携

経費の記録は、取引先を入口が読んで渡し、消費税と仕訳は自分のAdapterとRepositoryが公開操作を呼ぶ。確かめられなければ、理由ごとの符号で断ってから保存する。

- 支払先の登録と税額は `infrastructure/adapters/expense-tax.adapter` が `accounting/tax` の `tax-registrations` と `tax-calculator` で求め、`domain/services/reconcile-expense-tax.service.ts` が明細と照合する。
- 支払先の取引先は `external/counterparty` の `is-party-active` で支払った日に有効な仕入先かを、`is-customer-version-current` で名称と版が最新かを確かめる。
- 明細の案件と部門は、入口が確かめて真偽を渡す。最新の版の明細は `_cost_allocations.sql` のtriggerが `expense_lines` に置き、`interface/queries/read-project-expense-totals` が案件ごとに合計する。案件を消す入口は `interface/queries/is-project-referenced-by-expenses` を使う。
- 証憑はSystemの添付を申請した人の持ち物として確かめ、版の追記と同じバッチで結び付ける。結び付きは版と一緒に残らなければならないので、保存と同時に行う。`infrastructure/adapters/expense-evidence.adapter` がSystemの公開操作 `SystemAttachmentEvidence` を直接呼ぶ。
- 証憑は `interface/queries/read-expense-evidence` で開く。立て替えた本人でも、全員の経費を見られる人でもなければ、Systemの `authorize-submission-decider` で、その版の承認か取消の申請を判断する人かを確かめる。本体は `read-linked-attachment` が、監査を残してから返す。
- 仕訳の下書きは `infrastructure/repositories/expense.repository.ts` が `accounting/journal` の `journal-drafts` で作り、版の追記と同じバッチで保存する。案件と部門ごとに行を分け、未払金も部門ごとに分ける。勘定科目はrouteが設定から読んで渡す。

## 検証

版の遷移と照合は `domain` の隣の単体試験、確認の順序は `application` の型付きの偽物で、保存、権限、承認、税額、証憑、trigger、仕訳の下書きは `apps/web/src/routes/accounting.expenses.d1.test.ts`、証憑を開ける人の範囲は証憑のrouteの隣の試験でローカルD1に対して確かめる。
