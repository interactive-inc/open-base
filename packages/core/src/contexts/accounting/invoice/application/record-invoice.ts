import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalculateInvoiceTax } from "@open-base/core/accounting/invoice/interface/queries/calculate-invoice-tax"
import type { IsTaxProfileVersionCurrent } from "@open-base/core/accounting/tax/interface/queries/is-tax-profile-version-current"
import type { IsContractActive } from "@open-base/core/commerce/contract/interface/queries/is-contract-active"
import type { ReadOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import type { IsSubjectContact } from "@open-base/core/external/contact/interface/queries/is-subject-contact"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import type { ReadCounterpartySubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-subject"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"

type Deps = Readonly<{
  invoiceRepository: InvoiceRepository
  approval: VerifyApprovedSubmission
  calculateInvoiceTax: CalculateInvoiceTax
  readOrderAgreement: ReadOrderAgreement
  readCounterpartySubject: ReadCounterpartySubject
  isSubjectContact: IsSubjectContact
  isPartyActive: IsPartyActive
  isCustomerVersionCurrent: IsCustomerVersionCurrent
  isTaxProfileVersionCurrent: IsTaxProfileVersionCurrent
  isContractActive: IsContractActive
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "invoice" | "return"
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
  }[]
  note: string | null
  status: "draft" | "voided" | "issued" | "discarded"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "issued"; application_number: number }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  contact?: { id: string; revision: number } | null | undefined
  key: string
  accountId: string
  procedure: string | undefined
  at: Date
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
    const command = {
      ...omitKeys(props, ["key", "accountId", "procedure", "at", "journal"]),
      contact: props.contact ?? null,
    }

    const loaded = await this.deps.invoiceRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(InvoiceEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("invoice_revision_conflict")
    }

    const change = props.change
    const drafting = change.type === "drafted" || change.type === "revised"

    const drafted = drafting
      ? await this.deps.calculateInvoiceTax.execute({ invoice: command })
      : null

    if (drafted instanceof ApplicationError) {
      return drafted
    }

    const approving = change.type === "issued" || change.type === "voided"
    const author = change.type === "issued" ? latest?.prepared_by : props.accountId

    const authorization =
      approving && latest && recordedAt && author
        ? await this.deps.approval.execute({
            number: change.application_number,
            author,
            submittedAt: recordedAt,
            procedure: props.procedure,
            accountId: props.accountId,
            at: props.at,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("invoice_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("invoice_approval_invalid", undefined, { cause: authorization })
    }

    const checking = drafting || change.type === "issued"

    const original =
      props.original && checking
        ? await this.deps.invoiceRepository.findOriginal(props.original.invoice_id, props.id)
        : null

    const order =
      props.basis?.type === "order" && checking
        ? await this.deps.readOrderAgreement.execute({ id: props.basis.order_id })
        : null

    const invoice = InvoiceEntity.change(latest, command, {
      accountId: props.accountId,
      approval: authorization?.approval ?? null,
      drafting: drafted,
      original,
      order: order?.agreement ?? null,
    })

    if (invoice instanceof ApplicationError) {
      return invoice
    }

    const failure = invoice.checksReferences ? await this.checkReferences(invoice) : null

    if (failure) {
      return failure
    }

    const entry =
      invoice.status === "issued" && props.journal
        ? new InvoiceJournal().invoice(invoice, props.journal.accounts, props.journal.entryId)
        : null

    return this.deps.invoiceRepository.save(invoice, props.key, entry)
  }

  /** 送る相手の連絡先、取引先、契約、発行者の登録情報を確かめる。 */
  private async checkReferences(invoice: InvoiceEntity) {
    const customer = invoice.counterparty

    if (invoice.contact) {
      const subject = await this.deps.readCounterpartySubject.execute({ id: customer.id })

      if (!subject) {
        return new NotFoundError("counterparty_not_found")
      }

      const isContactUsable = await this.deps.isSubjectContact.execute({
        contact: invoice.contact,
        subject,
        on: invoice.issuedOn,
      })

      if (!isContactUsable) {
        return new ConflictError("invoice_contact_mismatch")
      }
    }

    const isCustomerActive = await this.deps.isPartyActive.execute({
      id: customer.id,
      role: "customer",
      date: invoice.issuedOn,
    })

    if (!isCustomerActive) {
      return new ConflictError("invoice_customer_inactive")
    }

    const isCustomerCurrent = await this.deps.isCustomerVersionCurrent.execute({
      id: customer.id,
      revision: customer.revision,
      name: customer.name,
    })

    if (!isCustomerCurrent) {
      return new ConflictError("invoice_customer_outdated")
    }

    if (invoice.status === "issued") {
      const isIssuerCurrent = await this.deps.isTaxProfileVersionCurrent.execute({
        id: invoice.issuer.profile.id,
        revision: invoice.issuer.profile.revision,
      })

      if (!isIssuerCurrent) {
        return new ConflictError("invoice_issuer_outdated")
      }
    }

    if (invoice.basis?.type !== "contract") {
      return null
    }

    const contract = { id: invoice.basis.contract_id, revision: invoice.basis.contract_revision }

    for (const date of [invoice.basis.period.starts_on, invoice.basis.period.ends_on]) {
      const isContractActive = await this.deps.isContractActive.execute({
        contract,
        counterpartyId: customer.id,
        date,
      })

      if (!isContractActive) {
        return new ConflictError("invoice_contract_inactive")
      }
    }

    return null
  }
}
