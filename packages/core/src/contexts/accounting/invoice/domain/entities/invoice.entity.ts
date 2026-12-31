import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { InvoiceTaxingValue } from "@open-base/core/accounting/invoice/domain/values/invoice-taxing.value"
import { CheckInvoiceOrderService } from "@open-base/core/accounting/invoice/domain/services/check-invoice-order.service"
import { CheckInvoiceOriginalService } from "@open-base/core/accounting/invoice/domain/services/check-invoice-original.service"
import { ReconcileInvoiceTaxService } from "@open-base/core/accounting/invoice/domain/services/reconcile-invoice-tax.service"

/** 版を足すときに、請求書の外から読んで確かめるもの。 */
type References = Readonly<{
  accountId: string
  /** 交付と取消の版で、直前の版を本文にした申請の承認。 */
  approval: ApprovedSubmission | null
  /** 下書きと訂正の版で、消費税の公開操作で求めた発行者と税額。 */
  drafting: unknown
  /** 返還の請求書と、修正して交付し直す請求書の元の請求書の最新の版と、他の返還の請求書で返した税額。 */
  original: Readonly<{
    invoice: InvoiceChangeValue
    taxing: InvoiceTaxingValue
    returned: readonly InvoiceTaxingValue[]
  }> | null
  /** 受注から作る請求書の、受注で合意した条件。 */
  order: Readonly<{
    customer_id: string
    currency: string
    lines: readonly Readonly<{
      offering_name: string
      quantity: number
      unit_minor: number
      discount_minor: number
    }>[]
  }> | null
}>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: InvoiceChangeValue
  taxing: InvoiceTaxingValue
  /** 最後の下書きの版を記録した人のアカウント。交付の承認は、この人以外の判断を求める。 */
  preparedBy: string
  approval: Readonly<{ application_number: number; invoice_revision: number }> | null
}>

/**
 * 請求書の版。下書きは訂正でき、本人以外の承認を受けた下書きの版だけを交付する。交付した版の内容は
 * 変えず、誤りは承認を受けた取消と修正した請求書の交付で、返品や値引きは返還の請求書で直す。会社が付けた番号は、
 * 付けた後の版で変えない。
 */
export class InvoiceEntity {
  readonly version
  readonly taxing
  readonly preparedBy
  readonly approval

  constructor(props: Props) {
    this.version = props.version
    this.taxing = props.taxing
    this.preparedBy = props.preparedBy
    this.approval = props.approval
    Object.freeze(this)
  }

  /** 最初の下書き。 */
  static open(command: InvoiceChangeValue, context: References) {
    if (command.expected_revision !== 0) {
      return new ConflictError("invoice_revision_conflict")
    }

    if (command.change.type !== "drafted") {
      return new ConflictError("invalid_invoice_transition")
    }

    const taxing = InvoiceEntity.reconcile(command, context.drafting)

    if (taxing instanceof ApplicationError) {
      return taxing
    }

    const failure = InvoiceEntity.checkSources(command, taxing, context)

    return (
      failure ??
      new InvoiceEntity({ version: command, taxing, preparedBy: context.accountId, approval: null })
    )
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 取引先、連絡先、契約、発行者を保存の前に確かめる版か。 */
  get checksReferences() {
    return this.version.isDraft || this.version.change.type === "issued"
  }

  /**
   * 承認の申請の本文。請求書の交付と、交付した請求書の取消を同じ手続きで判断し、`invoice_action` で区別する。
   * 他の版は申請に回せないので null。版は追記だけで変えないため、請求書の識別子と版で承認する内容が一つに
   * 決まる。`invoice_terms` は判断の画面に出す要約で、明細は件数だけを載せる。番号は、付けた請求書にだけ載せる。
   */
  get approvalPayload() {
    if (this.version.status !== "draft" && this.version.status !== "issued") {
      return null
    }

    return {
      invoice_action: this.version.status === "draft" ? "issue" : "void",
      invoice_record_id: this.id,
      invoice_record_revision: this.revision,
      invoice_terms: JSON.stringify({
        kind: this.version.kind,
        qualified: this.taxing.issuer.registration_number === null ? false : undefined,
        number: this.version.number,
        billing_plan: this.version.billing_plan,
        counterparty: this.version.counterparty.name,
        issued_on: this.version.issued_on,
        due_on: this.version.due_on,
        total_minor: this.taxing.tax.total_minor,
        tax_minor: this.taxing.tax.tax_minor,
        line_count: this.version.lines.length,
        original: this.version.original?.invoice_id ?? null,
      }),
    }
  }

  /** 次の版。交付と取消の版は、下書きの版で求めた発行者と税額を引き継ぐ。 */
  change(command: InvoiceChangeValue, context: References) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("invoice_revision_conflict")
    }

    if (!this.isOpenTo(command)) {
      return new ConflictError("invoice_final")
    }

    if (command.id !== this.id || !this.allows(command)) {
      return new ConflictError("invalid_invoice_transition")
    }

    const taxing = command.isDraft
      ? InvoiceEntity.reconcile(command, context.drafting)
      : this.taxing

    if (taxing instanceof ApplicationError) {
      return taxing
    }

    const failure =
      command.isDraft || command.change.type === "issued"
        ? InvoiceEntity.checkSources(command, taxing, context)
        : null

    if (failure) {
      return failure
    }

    const approval = this.approve(command, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    return new InvoiceEntity({
      version: command,
      taxing,
      preparedBy: command.isDraft ? context.accountId : this.preparedBy,
      approval,
    })
  }

  /** 交付した請求書には取消だけを、下書きには全ての版を足せる。ほかの状態には足せない。 */
  private isOpenTo(command: InvoiceChangeValue) {
    return (
      this.version.status === "draft" ||
      (this.version.status === "issued" && command.change.type === "voided")
    )
  }

  private allows(command: InvoiceChangeValue) {
    switch (command.change.type) {
      case "drafted":
        return false
      case "revised":
        return (
          command.hasSameOrigin(this.version) &&
          (this.version.number === undefined || command.number === this.version.number)
        )
      case "issued":
      case "discarded":
        return this.version.status === "draft" && command.hasSameContent(this.version)
      case "voided":
        return this.version.status === "issued" && command.hasSameContent(this.version)
    }
  }

  /** 求めた発行者と税額を確かめ、明細と一致するときだけ版に固定する。0円の請求書は作らない。 */
  private static reconcile(command: InvoiceChangeValue, drafting: unknown) {
    const taxing = InvoiceTaxingValue.from(drafting)

    if (taxing instanceof ApplicationError) {
      return taxing
    }

    const mismatch = new ReconcileInvoiceTaxService().reconcileInvoiceTax(command, taxing)

    if (mismatch) {
      return mismatch
    }

    return taxing.tax.total_minor > 0 ? taxing : new ConflictError("invoice_amount_invalid")
  }

  /** 元になった受注と、訂正か返還の元の請求書を確かめる。 */
  private static checkSources(
    command: InvoiceChangeValue,
    taxing: InvoiceTaxingValue,
    context: References,
  ) {
    return (
      new CheckInvoiceOrderService().checkInvoiceOrder(command, context.order) ??
      new CheckInvoiceOriginalService().checkInvoiceOriginal(command, taxing, context.original)
    )
  }

  /** 交付と取消の版では、直前の版を本文にした承認を確かめる。 */
  private approve(command: InvoiceChangeValue, approval: ApprovedSubmission | null) {
    if (command.change.type !== "issued" && command.change.type !== "voided") {
      return null
    }

    const payload = this.approvalPayload

    if (!payload || !approval?.matches(command.change.application_number, payload)) {
      return new ConflictError("invoice_approval_invalid")
    }

    return {
      application_number: command.change.application_number,
      invoice_revision: this.revision,
    }
  }
}
