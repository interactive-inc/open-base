import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { invoiceApprovalRules } from "@open-base/core/accounting/invoice/lib/invoice-approval-rules"
import {
  type InvoiceOrderAgreement,
  CheckInvoiceOrderService,
} from "@open-base/core/accounting/invoice/domain/services/check-invoice-order.service"
import {
  type InvoiceOriginalTarget,
  CheckInvoiceOriginalService,
} from "@open-base/core/accounting/invoice/domain/services/check-invoice-original.service"
import { ReconcileInvoiceTaxService } from "@open-base/core/accounting/invoice/domain/services/reconcile-invoice-tax.service"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"
import {
  type InvoiceTaxResult,
  invoiceTaxRules,
} from "@open-base/core/accounting/invoice/lib/invoice-tax-rules"

/**
 * 適格請求書の発行者。自社の消費税の登録情報の名称と、交付の日に効力のある登録番号と、読んだ登録情報の版。
 * 交付するまで登録情報の版が変わっていないことを、交付と同じバッチで確かめる。
 */
export const invoiceIssuerSchema = z.strictObject({
  name: invoiceFieldRules.textSchema,
  registration_number: z.string().regex(/^T\d{13}$/),
  profile: z.strictObject({ id: z.uuid(), revision: z.number().int().min(1) }),
})
export type InvoiceIssuer = z.infer<typeof invoiceIssuerSchema>

/** 下書きと訂正の版で、合成側が消費税の公開操作で求めた発行者と税額。 */
const draftingSchema = z.strictObject({
  issuer: invoiceIssuerSchema,
  tax: invoiceTaxRules.resultSchema,
})

const derivedSchema = z.strictObject({
  issuer: invoiceIssuerSchema,
  tax_result: invoiceTaxRules.resultSchema,
  total_minor: invoiceFieldRules.positiveMinorSchema,
  prepared_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: invoiceFieldRules.applicationNumberSchema,
      invoice_revision: z.number().int().min(1),
    })
    .nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const invoiceSnapshotSchema = InvoiceChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(InvoiceChangeValue.isConsistent, "inconsistent invoice")
  .refine((invoice) => invoice.total_minor === invoice.tax_result.total_minor, "invoice total")
export type InvoiceSnapshot = InvoiceChangeValue & Derived

function contentOf(source: InvoiceChangeValue) {
  const rest = omitKeys(source, ["expected_revision", "status", "change", "reason"])

  return rest
}

function allowsTransition(previous: InvoiceChangeValue, next: InvoiceChangeValue) {
  switch (next.change.type) {
    case "drafted":
      return false
    case "revised":
      return (
        previous.status === "draft" &&
        previous.kind === next.kind &&
        sameJson(previous.original, next.original)
      )
    case "issued":
    case "discarded":
      return previous.status === "draft" && sameJson(contentOf(previous), contentOf(next))
    case "voided":
      return previous.status === "issued" && sameJson(contentOf(previous), contentOf(next))
  }
}

export type InvoiceContext = Readonly<{
  accountId: string
  /** 交付と取消の版で、直前の版を本文にした申請の承認。 */
  approval: ApprovedSubmission | null
  /** 下書きと訂正の版で、合成側が消費税の公開操作で求めた発行者と税額。 */
  drafting: unknown
  /** 返還の請求書と、修正して交付し直す請求書の元の請求書。 */
  original: InvoiceOriginalTarget | null
  /** 受注から作る請求書の、受注で合意した条件。 */
  order: InvoiceOrderAgreement | null
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  kind: "return" | "invoice"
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
  contact: { id: string; revision: number } | null
  issuedOn: string
  dueOn: string | null
  priceBasis: "inclusive" | "exclusive"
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
  status: "draft" | "voided" | "discarded" | "issued"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "issued"; application_number: number }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  issuer: {
    name: string
    registration_number: string
    profile: { id: string; revision: number }
  }
  taxResult: InvoiceTaxResult
  totalMinor: number
  preparedBy: string
  approval: { application_number: number; invoice_revision: number } | null
  checksReferences: boolean
}>

/**
 * 請求書の版。下書きは訂正でき、本人以外の承認を受けた下書きの版だけを交付する。交付した版の内容は
 * 変えず、誤りは承認を受けた取消と修正した請求書の交付で、返品や値引きは返還の請求書で直す。
 */
export class InvoiceEntity {
  readonly id
  readonly expectedRevision
  readonly kind
  readonly original
  readonly basis
  readonly counterparty
  readonly contact
  readonly issuedOn
  readonly dueOn
  readonly priceBasis
  readonly lines
  readonly note
  readonly status
  readonly change
  readonly reason
  readonly issuer
  readonly taxResult
  readonly totalMinor
  readonly preparedBy
  readonly approval
  readonly checksReferences

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.kind = props.kind
    this.original = props.original
    this.basis = props.basis
    this.counterparty = props.counterparty
    this.contact = props.contact
    this.issuedOn = props.issuedOn
    this.dueOn = props.dueOn
    this.priceBasis = props.priceBasis
    this.lines = props.lines
    this.note = props.note
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    this.issuer = props.issuer
    this.taxResult = props.taxResult
    this.totalMinor = props.totalMinor
    this.preparedBy = props.preparedBy
    this.approval = props.approval
    this.checksReferences = props.checksReferences
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      kind: this.kind,
      original: this.original,
      basis: this.basis,
      counterparty: this.counterparty,
      contact: this.contact,
      issued_on: this.issuedOn,
      due_on: this.dueOn,
      price_basis: this.priceBasis,
      lines: this.lines,
      note: this.note,
      status: this.status,
      change: this.change,
      reason: this.reason,
      issuer: this.issuer,
      tax_result: this.taxResult,
      total_minor: this.totalMinor,
      prepared_by: this.preparedBy,
      approval: this.approval,
    }
  }

  /** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
  static commandOf(snapshot: InvoiceSnapshot): Readonly<InvoiceChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return InvoiceChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 下書きの版は交付を、交付した版は取消を申請する本文。他の版は申請に回せない。 */
  static approvalPayloadOf(snapshot: InvoiceSnapshot) {
    const action =
      snapshot.status === "draft" ? "issue" : snapshot.status === "issued" ? "void" : null

    if (action === null) {
      return null
    }

    return invoiceApprovalRules.payload(action, snapshot, {
      kind: snapshot.kind,
      counterparty: snapshot.counterparty.name,
      issued_on: snapshot.issued_on,
      due_on: snapshot.due_on,
      total_minor: snapshot.total_minor,
      tax_minor: snapshot.tax_result.tax_minor,
      line_count: snapshot.lines.length,
      original: snapshot.original?.invoice_id ?? null,
    })
  }

  static change(
    previous: InvoiceSnapshot | null,
    input: InvoiceChangeValue,
    context: InvoiceContext,
  ): InvoiceEntity | ConflictError {
    const next = new InvoiceChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("invoice_revision_conflict")
    }

    if (
      previous &&
      (previous.status === "voided" ||
        previous.status === "discarded" ||
        (previous.status === "issued" && next.change.type !== "voided"))
    ) {
      return new ConflictError("invoice_final")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_invoice_transition")
    }

    const prior = previous ? InvoiceEntity.commandOf(previous) : null
    const allowed = prior ? allowsTransition(prior, next) : next.change.type === "drafted"

    if (!allowed) {
      return new ConflictError("invalid_invoice_transition")
    }

    const type = next.change.type
    const drafting = type === "drafted" || type === "revised"
    const computed = drafting ? draftingSchema.safeParse(context.drafting) : null

    if (computed && !computed.success) {
      return new ConflictError("invoice_tax_mismatch")
    }

    const issuer = computed?.data.issuer ?? previous?.issuer
    const tax = computed?.data.tax ?? previous?.tax_result

    if (!issuer || !tax) {
      return new ConflictError("invalid_invoice_transition")
    }

    if (computed && new ReconcileInvoiceTaxService().reconcileInvoiceTax(next, tax)) {
      return new ConflictError("invoice_tax_mismatch")
    }

    if (tax.total_minor <= 0) {
      return new ConflictError("invoice_amount_invalid")
    }

    if (drafting || type === "issued") {
      const failure =
        new CheckInvoiceOrderService().checkInvoiceOrder(next, context.order) ??
        new CheckInvoiceOriginalService().checkInvoiceOriginal(next, tax, context.original)

      if (failure) {
        return failure
      }
    }

    const approval = InvoiceEntity.approve(previous, next, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const snapshot = invoiceSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      kind: next.kind,
      original: next.original,
      basis: next.basis,
      counterparty: next.counterparty,
      issued_on: next.issued_on,
      due_on: next.due_on,
      price_basis: next.price_basis,
      lines: next.lines,
      note: next.note,
      status: next.status,
      change: next.change,
      reason: next.reason,
      contact: next.contact,
      issuer,
      tax_result: tax,
      total_minor: tax.total_minor,
      prepared_by: drafting ? context.accountId : previous?.prepared_by,
      approval,
    })

    return new InvoiceEntity({
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      kind: snapshot.kind,
      original: snapshot.original,
      basis: snapshot.basis,
      counterparty: snapshot.counterparty,
      contact: snapshot.contact,
      issuedOn: snapshot.issued_on,
      dueOn: snapshot.due_on,
      priceBasis: snapshot.price_basis,
      lines: snapshot.lines,
      note: snapshot.note,
      status: snapshot.status,
      change: snapshot.change,
      reason: snapshot.reason,
      issuer: snapshot.issuer,
      taxResult: snapshot.tax_result,
      totalMinor: snapshot.total_minor,
      preparedBy: snapshot.prepared_by,
      approval: snapshot.approval,
      checksReferences: drafting || type === "issued",
    })
  }

  /** 交付と取消の版では、直前の版を本文にした承認を確かめる。 */
  private static approve(
    previous: InvoiceSnapshot | null,
    next: InvoiceChangeValue,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "issued" && next.change.type !== "voided") {
      return null
    }

    const payload = previous && InvoiceEntity.approvalPayloadOf(previous)

    if (!payload || !approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("invoice_approval_invalid")
    }

    return {
      application_number: next.change.application_number,
      invoice_revision: payload.invoice_record_revision,
    }
  }
}
