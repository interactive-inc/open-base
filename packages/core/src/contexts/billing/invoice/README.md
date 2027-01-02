# 請求と入金

請求書、返還の請求書、入金、消し込みと返金の版を所有する。記録と税額の照合までにとどめ、送金、引き落とし、書面の作成と送付をしない。

## 版と導く表

`invoice_revisions` と `invoice_payment_revisions` に版を追記する。更新と削除はtriggerが拒否する。

- 交付の版を足すと、triggerが `invoice_issues`（交付の番号、種類、受け手、元の請求書、期日、合計）を導く。入金の版を足すと、triggerが `invoice_allocations`（版ごとの請求書への消し込み）を導く。どちらも直接は書かない。
- 交付した内容の固定、金額と税額の一致、返還の上限、修正の結び付き、受注明細の数量範囲と契約の期間の二重の請求、請求書ごとの残りを超える消し込みは、ドメインとtriggerの両方で確かめる。triggerの拒否は各repositoryが、理由を `code` に持つ `ConflictError` に直して返す。
- 会社が付ける番号（`number`）は、交付の番号とは別に版が持つ。ほかの請求書と重ならないことを `application/record-invoice` が保存の前に確かめ、同時に届いた二つはtriggerが断る。
- 明細と消し込みは一つのJSONの値で渡し、`json_each` で展開する。行の数によらず束縛の数は増えない。
- 売掛金は `infrastructure/adapters/invoice-receivable.adapter.ts` が、交付の表、返還の請求書、指定時点までの入金ごとの最新の版の消し込みから求める。
- 返金は既存の入金の版に `refunds` を持たせる。支払額から消し込みと有効な返金を差し引いた残りだけを再び使える。

## 承認

入金は `INVOICE_PAYMENT_APPROVAL_PROCEDURE` を設定した場合に限り、全ての変更で `PaymentChangeValue.approvalPayload` と承認した申請を照合する。申請した人、手続きの版、時刻、別人の承認を確かめる。承認のための本文の作成は版を書かない。

交付と取消は、ドメインが申請の本文（`domain/entities/invoice.entity.ts` の `approvalPayload`）を作り、`application/record-invoice` がSystemの `workflow/domain/values/approved-submission.value` で承認を読む。ドメインは本文と版が一致し、申請した人以外が承認したことを確かめる。交付の申請者は下書きの版を記録した人、取消の申請者は取り消す人。

## 他のcontextとの連携

請求と入金の記録は、取引先、連絡先、契約、受注を入口が読んで渡し、消費税と仕訳は自分のAdapterとRepositoryが公開操作を呼ぶ。確かめられなければ、理由ごとの符号で断ってから保存する。

- 発行者と税額は `infrastructure/adapters/invoice-tax.adapter` が `tax/tax` の `tax-registrations` と `tax-calculator` で求め、`domain/services/reconcile-invoice-tax.service.ts` が明細と照合する。交付の版は、発行者の登録情報の版が最新かを `infrastructure/adapters/invoice-issuer.adapter` で確かめる。
- 受注の合意した条件は `sales/order` の `read-order-agreement` で読み、`domain/services/check-invoice-order.service.ts` が明細と照合する。下書き、訂正、交付の版を保存するときは、triggerも受注が取り消されていないことを確かめる。契約は `contract/contract` の `is-contract-active` で、請求する期間の初日と末日に有効かを確かめる。
- 取引先は `party/counterparty` の `is-party-active` で交付の日に有効な顧客かを、`is-customer-version-current` で名称と版が最新かを確かめる。
- 送る相手の連絡先（`contact`）は識別子と版で指す。取引先の主体を `party/counterparty` の `read-counterparty-subject` で読み、`party/contact` の `is-subject-contact` で主体の使える連絡先の最新の版かを確かめる。受け手の名称は取引先の名称の写しのまま持ち、宛先は写さない。交付した版の連絡先は、ドメインの内容の比較と `invoice_content_fixed` のtriggerの両方で変えさせない。
- 予定の版と回（`billing_plan`）を指定した請求書だけ、`billing/billing` の `prepare-billing-plan-invoice` がその回を照合する。入口は `billing` と `billing:read` を、交付と取消では `billing:write` も確認し、会社の今日を `RevisionAccess.today` に渡す。予定の版と監査は請求書と同じバッチに並べる。
- 仕訳の下書きは各repositoryが `ledger/journal` の `journal-drafts` で作り、版の追記と同じバッチで保存する。勘定科目はrouteが設定から読んで渡す。返還や返金では貸借を入れ替え、取消では元の計上済み仕訳の明細を使って逆仕訳の下書きを作る。
- `interface/queries/read-basis-invoices` は、受注の明細を指す請求書と、`billing/billing` の `read-project-billed-invoices` が答えた請求書の額を、採算のために返す。

## 検証

版の遷移と照合は `domain` の隣の単体試験、確認の順序は `application` の型付きの偽物で、保存、権限、承認、trigger、同時の消し込み、仕訳の下書きは `apps/web/src/routes/accounting.invoices.d1.test.ts` でローカルD1に対して確かめる。見積の提出から受注、予定、請求、消込、仕訳の計上、試算表までは `apps/web/tests/accounting/long-quotation.d1.test.ts` で確かめる。
