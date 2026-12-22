# 請求と入金

請求書、返還の請求書、入金と消し込みの版を所有する。記録と税額の照合までにとどめ、送金、引き落とし、書面の作成と送付をしない。

## 版と導く表

`invoice_revisions` と `invoice_payment_revisions` に版を追記する。更新と削除はtriggerが拒否する。

- 交付の版を足すと、triggerが `invoice_issues`（交付の番号、種類、受け手、元の請求書、期日、合計）を導く。入金の版を足すと、triggerが `invoice_allocations`（版ごとの請求書への消し込み）を導く。どちらも直接は書かない。
- 交付した内容の固定、金額と税額の一致、返還の上限、修正の結び付き、受注の明細と契約の期間の二重の請求、請求書ごとの残りを超える消し込みは、ドメインとtriggerの両方で確かめる。triggerの拒否は各repositoryが、理由を `code` に持つ `ConflictError` に直して返す。
- 明細と消し込みは一つのJSONの値で渡し、`json_each` で展開する。行の数によらず束縛の数は増えない。
- 売掛金は `infrastructure/adapters/invoice-receivable.adapter.ts` が、交付の表、返還の請求書、入金ごとに最新の版の消し込みから求める。

## 承認

交付と取消は、ドメインが申請の本文（`lib/invoice-approval-rules.ts`）を作り、合成側がSystemの `workflow/interface/operations/verify-approved-submission` で取得した承認を渡す。ドメインは本文と版が一致し、申請した人以外が承認したことを確かめる。交付の申請者は下書きの版を記録した人、取消の申請者は取り消す人。

## 他のcontextとの連携

業務context同士は直接依存しないため、合成側（`apps/web/src/api/http/accounting/invoice-integration.ts`）が各所有者の公開操作を呼び、`application` の `InvoiceReferences` として渡す。

- 発行者と税額は `accounting/tax` の `open-tax-registrations` と `open-tax-calculator` で求め、`domain/services/reconcile-invoice-tax.service.ts` が明細と照合する。読んだ登録情報の版は `require-tax-profile-version` で同じバッチに確かめる。
- 受注の合意した条件は `commerce/order` の `read-order-agreement` で読み、`domain/services/check-invoice-order.service.ts` が明細と照合する。取引先は `external/counterparty`、契約は `commerce/contract` の照合の文を同じバッチに並べる。
- 送る相手の連絡先（`contact`）は識別子と版で指す。取引先の主体を `external/counterparty` の `read-counterparty-subject` で読み、`external/contact` の `is-subject-contact` で主体の使える連絡先の最新の版かを読み、同じ条件の文を版の追記と同じバッチに並べる。受け手の名称は取引先の名称の写しのまま持ち、宛先は写さない。交付した版の連絡先は、ドメインの内容の比較と `0056_invoice_contacts.sql` のtriggerの両方で変えさせない。
- 仕訳の下書きは `apps/web/src/api/http/accounting/invoice-journal-writer.ts` が `accounting/journal` の `journal-drafts` で作り、版の追記と同じバッチに並べる。

## 検証

版の遷移と照合は `domain` の隣の単体試験、確認の順序と同じバッチに並べる文は `application` の型付きの偽物で、保存、権限、承認、trigger、同時の消し込み、仕訳の下書きは `apps/web/src/routes/accounting.invoices.d1.test.ts` でローカルD1に対して確かめる。
