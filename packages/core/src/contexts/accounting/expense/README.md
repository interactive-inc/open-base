# 経費精算

従業員が立て替えた経費の申請、承認、取消と、払い戻した事実の版を所有する。記録と税額の照合までにとどめ、精算金の送金をしない。

## 版と導く表

`expense_revisions` に版を追記する。更新と削除はtriggerが拒否する。

- 証憑の版を足すと、triggerが `expense_receipts`（証憑の内容のハッシュごとに、使っている申請と版）を導く。直接は書かない。取り消した申請と取り下げた下書きの証憑はtriggerが外し、同じ証憑で申請し直せる。
- 申請した人と訂正の元の固定、承認した内容の固定、証憑を外さないこと、明細の合計、同じ証憑の二重の申請、本人による払い戻しの記録、訂正の結び付きは、ドメインとtriggerの両方で確かめる。triggerの拒否はrepositoryが、理由を `code` に持つ `ConflictError` に直して返す。
- 明細と証憑は一つのJSONの値で持ち、検索の条件は `json_each` で展開する。

## 承認

承認と取消は、ドメインが申請の本文（`lib/expense-approval-rules.ts`）を作り、合成側がSystemの `workflow/interface/operations/verify-approved-submission` で取得した承認を渡す。ドメインは本文と版が一致し、申請した人以外が承認したことを確かめる。承認の申請者は下書きの版を記録した人、取消の申請者は取り消す人。

## 他のcontextとの連携

業務context同士は直接依存しないため、合成側（`apps/web/src/api/http/accounting/expense-integration.ts`）が各所有者の公開操作を呼び、`application` の `ExpenseReferences` として渡す。

- 支払先の登録と税額は `apps/web/src/api/http/accounting/expense-tax-calculation.ts` が `accounting/tax` の `open-tax-registrations` と `open-tax-calculator` で求め、`domain/services/reconcile-expense-tax.service.ts` が明細と照合する。読んだ登録情報の版は `require-tax-profile-version` で同じバッチに確かめる。
- 証憑はSystemの添付を `system-attachment-evidence` で申請した人の持ち物として確かめ、版の追記と同じバッチで結び付ける。支払先の取引先は `external/counterparty` の照合の文を同じバッチに並べる。
- 仕訳の下書きは `apps/web/src/api/http/accounting/expense-journal-writer.ts` が `accounting/journal` の `journal-drafts` で作り、版の追記と同じバッチに並べる。

## 検証

版の遷移と照合は `domain` の隣の単体試験、確認の順序と同じバッチに並べる文は `application` の型付きの偽物で、保存、権限、承認、税額、証憑、trigger、仕訳の下書きは `apps/web/src/routes/accounting.expenses.d1.test.ts` でローカルD1に対して確かめる。
