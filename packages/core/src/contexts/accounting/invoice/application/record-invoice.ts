import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { InvoiceIssuerAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-issuer.adapter"
import type { InvoiceTaxAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-tax.adapter"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"

type Deps = Readonly<{
  invoiceRepository: InvoiceRepository
  invoiceTaxAdapter: InvoiceTaxAdapter
  invoiceIssuerAdapter: InvoiceIssuerAdapter
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "invoice" | "return"
  /** 会社が請求書に付ける番号。付けないなら省く。 */
  number?: string | undefined
  /** 一回に一枚だけ請求する。下書きに指定した予定の版と回を交付まで固定する。 */
  billing_plan?: { id: string; revision: number; line: number } | undefined
  original: { invoice_id: string } | null
  basis:
    | { type: "order"; order_id: string }
    | {
        type: "contract"
        contract_id: string
        contract_revision: number
        period: { starts_on: string; ends_on: string }
      }
    | null
  counterparty: { id: string; revision: number; name: string }
  issued_on: string
  due_on: string | null
  price_basis: "inclusive" | "exclusive"
  lines: {
    description: string
    quantity: number
    unit_minor: number
    discount_minor: number
    amount_minor: number
    tax: {
      category: string
      taxed_on: string
      date_basis: string
      transitional: Record<string, string> | null
    }
    order_line: number | null
    order_start?: number | undefined
  }[]
  note: string | null
  status: "draft" | "voided" | "issued" | "discarded"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | {
        type: "issued"
        application_number: number
        copy?: { sha256: string; byte_size: number } | undefined
      }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  contact?: { id: string; revision: number } | null | undefined
  key: string
  accountId: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 受注から作る下書き、訂正、交付の版で、確定して取り消していない受注の合意した条件。無ければ null。 */
  order: {
    customer_id: string
    currency: string
    lines: { offering_name: string; quantity: number; unit_minor: number; discount_minor: number }[]
  } | null
  /** 連絡先を指す下書き、訂正、交付の版で、取引先が記録されているか。 */
  isCounterpartyRecorded: boolean
  /** 連絡先を指す下書き、訂正、交付の版で、取引先の主体の交付の日に使える連絡先か。 */
  isContactUsable: boolean
  /** 下書き、訂正、交付の版で、取引先が交付の日に顧客として有効か。 */
  isCustomerActive: boolean
  /** 下書き、訂正、交付の版で、取引先の名称と版が最新か。 */
  isCustomerCurrent: boolean
  /** 契約から作る下書き、訂正、交付の版で、請求する期間の最初と最後の日に契約が有効か。 */
  contractProof?: Parameters<InvoiceRepository["save"]>[3]
  /** 請求の予定を進める文か、予定と食い違ったときの失敗。予定を結ばない請求書では空。 */
  billing: Parameters<InvoiceRepository["save"]>[4]
  /** 交付の版で作る仕訳の下書きの識別子と勘定科目。仕訳の勘定科目を設定していなければ null。 */
  journal: {
    entryId: string
    accounts: { receivable: string; revenue: string; tax: string; cash: string }
  } | null
}>

/** 請求書の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordInvoice {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new InvoiceChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      kind: props.kind,
      number: props.number,
      billing_plan: props.billing_plan,
      original: props.original,
      basis: props.basis,
      counterparty: props.counterparty,
      contact: props.contact ?? null,
      issued_on: props.issued_on,
      due_on: props.due_on,
      price_basis: props.price_basis,
      lines: props.lines,
      note: props.note,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.invoiceRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("invoice_revision_conflict")
    }

    const drafted = command.isDraft
      ? await this.deps.invoiceTaxAdapter.execute({ invoice: command })
      : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = props.change.type === "issued" || props.change.type === "voided"
    const author = props.change.type === "issued" ? loaded.latest?.preparedBy : props.accountId

    const approval =
      approving && loaded.latest && loaded.recordedAt && author
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("invoice_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("invoice_approval_invalid", undefined, { cause: approval })
    }

    const checking = command.isDraft || props.change.type === "issued"

    const original =
      props.original && checking
        ? await this.deps.invoiceRepository.findOriginal(props.original.invoice_id, props.id)
        : null

    const references = {
      accountId: props.accountId,
      approval,
      drafting: drafted,
      original,
      order: props.order,
    }

    const invoice = loaded.latest
      ? loaded.latest.change(command, references)
      : InvoiceEntity.open(command, references)

    if (invoice instanceof ApplicationError) {
      return invoice
    }

    const failure = invoice.checksReferences ? await this.checkReferences(invoice, props) : null

    if (failure) {
      return failure
    }

    const entry =
      (invoice.version.status === "issued" || invoice.version.status === "voided") && props.journal
        ? new InvoiceJournal().invoice(invoice, props.journal.accounts, props.journal.entryId)
        : null

    return this.deps.invoiceRepository.save(
      invoice,
      props.key,
      entry,
      invoice.checksReferences && invoice.version.basis?.type === "contract"
        ? (props.contractProof ?? null)
        : null,
      props.billing,
    )
  }

  /** 送る相手の連絡先、取引先、発行者の登録情報、契約、番号の重なりを確かめる。 */
  private async checkReferences(invoice: InvoiceEntity, props: Props) {
    if (invoice.version.contact && !props.isCounterpartyRecorded) {
      return new NotFoundError("counterparty_not_found")
    }

    if (invoice.version.contact && !props.isContactUsable) {
      return new ConflictError("invoice_contact_mismatch")
    }

    if (!props.isCustomerActive) {
      return new ConflictError("invoice_customer_inactive")
    }

    if (!props.isCustomerCurrent) {
      return new ConflictError("invoice_customer_outdated")
    }

    if (!(await this.deps.invoiceIssuerAdapter.execute({ invoice }))) {
      return new ConflictError("invoice_issuer_outdated")
    }

    const basis = invoice.version.basis

    if (basis?.type === "contract") {
      if (
        !props.contractProof ||
        props.contractProof.id !== basis.contract_id ||
        props.contractProof.revision !== basis.contract_revision ||
        props.contractProof.customerId !== invoice.version.counterparty.id ||
        props.contractProof.from !== basis.period.starts_on ||
        props.contractProof.to !== basis.period.ends_on
      ) {
        return new ConflictError("invoice_contract_inactive")
      }

      if (!invoice.version.matchesContract(props.contractProof.pricing)) {
        return new ConflictError("invoice_contract_price_mismatch")
      }
    }

    if (
      invoice.version.number !== undefined &&
      (await this.deps.invoiceRepository.isNumberTaken(invoice.id, invoice.version.number))
    ) {
      return new ConflictError("invoice_number_taken")
    }

    return null
  }
}
