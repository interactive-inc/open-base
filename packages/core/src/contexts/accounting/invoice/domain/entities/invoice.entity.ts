import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  invoiceCommandSchema,
  invoiceFieldsSchema,
  isConsistentInvoice,
  type InvoiceCommand,
} from "@open-base/core/accounting/invoice/domain/invoice-command"
import { invoiceApprovalPayload } from "@open-base/core/accounting/invoice/domain/invoice-approval"
import {
  checkInvoiceOrder,
  type InvoiceOrderAgreement,
} from "@open-base/core/accounting/invoice/domain/policies/check-invoice-order.policy"
import {
  checkInvoiceOriginal,
  type InvoiceOriginalTarget,
} from "@open-base/core/accounting/invoice/domain/policies/check-invoice-original.policy"
import { reconcileInvoiceTax } from "@open-base/core/accounting/invoice/domain/policies/reconcile-invoice-tax.policy"
import {
  invoiceApplicationNumberSchema,
  invoicePositiveMinorSchema,
  invoiceTextSchema,
} from "@open-base/core/accounting/invoice/domain/schemas/invoice-field.schema"
import { invoiceTaxResultSchema } from "@open-base/core/accounting/invoice/domain/schemas/invoice-tax.schema"

/**
 * 適格請求書の発行者。自社の消費税の登録情報の名称と、交付の日に効力のある登録番号と、読んだ登録情報の版。
 * 交付するまで登録情報の版が変わっていないことを、交付と同じバッチで確かめる。
 */
export const invoiceIssuerSchema = z.strictObject({
  name: invoiceTextSchema,
  registration_number: z.string().regex(/^T\d{13}$/),
  profile: z.strictObject({ id: z.uuid(), revision: z.number().int().min(1) }),
})
export type InvoiceIssuer = z.infer<typeof invoiceIssuerSchema>

/** 下書きと訂正の版で、合成側が消費税の公開操作で求めた発行者と税額。 */
const draftingSchema = z.strictObject({
  issuer: invoiceIssuerSchema,
  tax: invoiceTaxResultSchema,
})

const derivedSchema = z.strictObject({
  issuer: invoiceIssuerSchema,
  tax_result: invoiceTaxResultSchema,
  total_minor: invoicePositiveMinorSchema,
  prepared_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: invoiceApplicationNumberSchema,
      invoice_revision: z.number().int().min(1),
    })
    .nullable(),
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const invoiceSnapshotSchema = invoiceFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isConsistentInvoice, "inconsistent invoice")
  .refine((invoice) => invoice.total_minor === invoice.tax_result.total_minor, "invoice total")
export type InvoiceSnapshot = InvoiceCommand & Derived

export type InvoiceFailure =
  | "invoice_revision_conflict"
  | "invoice_final"
  | "invalid_invoice_transition"
  | "invoice_tax_mismatch"
  | "invoice_amount_invalid"
  | "invoice_order_mismatch"
  | "invoice_original_invalid"
  | "invoice_return_exceeds"
  | "invoice_approval_invalid"

/** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
export function invoiceCommandOf(snapshot: InvoiceSnapshot): InvoiceCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return invoiceCommandSchema.parse(Object.fromEntries(entries))
}

/** 下書きの版は交付を、交付した版は取消を申請する本文。他の版は申請に回せない。 */
export function invoiceApprovalPayloadOf(snapshot: InvoiceSnapshot) {
  const action =
    snapshot.status === "draft" ? "issue" : snapshot.status === "issued" ? "void" : null
  if (action === null) return null
  return invoiceApprovalPayload(action, snapshot, {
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function contentOf({
  expected_revision: _r,
  status: _s,
  change: _c,
  reason: _x,
  ...rest
}: InvoiceCommand) {
  return rest
}

function allowsTransition(previous: InvoiceCommand, next: InvoiceCommand) {
  switch (next.change.type) {
    case "drafted":
      return false
    case "revised":
      return (
        previous.status === "draft" &&
        previous.kind === next.kind &&
        same(previous.original, next.original)
      )
    case "issued":
    case "discarded":
      return previous.status === "draft" && same(contentOf(previous), contentOf(next))
    case "voided":
      return previous.status === "issued" && same(contentOf(previous), contentOf(next))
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

/**
 * 請求書の版。下書きは訂正でき、本人以外の承認を受けた下書きの版だけを交付する。交付した版の内容は
 * 変えず、誤りは承認を受けた取消と修正した請求書の交付で、返品や値引きは返還の請求書で直す。
 */
export class InvoiceEntity {
  private constructor(
    readonly snapshot: Readonly<InvoiceSnapshot>,
    /** 取引先、契約、発行者の登録情報を、版の追記と同じバッチで確かめるか。 */
    readonly checksReferences: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: InvoiceSnapshot | null,
    input: InvoiceCommand,
    context: InvoiceContext,
  ): InvoiceEntity | InvoiceFailure {
    const next = invoiceCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "invoice_revision_conflict"
    if (
      previous &&
      (previous.status === "voided" ||
        previous.status === "discarded" ||
        (previous.status === "issued" && next.change.type !== "voided"))
    )
      return "invoice_final"
    if (previous && previous.id !== next.id) return "invalid_invoice_transition"
    const prior = previous ? invoiceCommandOf(previous) : null
    const allowed = prior ? allowsTransition(prior, next) : next.change.type === "drafted"
    if (!allowed) return "invalid_invoice_transition"
    const { type } = next.change
    const drafting = type === "drafted" || type === "revised"
    const computed = drafting ? draftingSchema.safeParse(context.drafting) : null
    if (computed && !computed.success) return "invoice_tax_mismatch"
    const issuer = computed?.data.issuer ?? previous?.issuer
    const tax = computed?.data.tax ?? previous?.tax_result
    if (!issuer || !tax) return "invalid_invoice_transition"
    if (computed && reconcileInvoiceTax(next, tax)) return "invoice_tax_mismatch"
    if (tax.total_minor <= 0) return "invoice_amount_invalid"
    if (drafting || type === "issued") {
      const failure =
        checkInvoiceOrder(next, context.order) ?? checkInvoiceOriginal(next, tax, context.original)
      if (failure) return failure
    }
    const approval = InvoiceEntity.approve(previous, next, context.approval)
    if (approval === "invoice_approval_invalid") return approval
    const snapshot = invoiceSnapshotSchema.parse({
      ...next,
      issuer,
      tax_result: tax,
      total_minor: tax.total_minor,
      prepared_by: drafting ? context.accountId : previous?.prepared_by,
      approval,
    })
    return new InvoiceEntity(snapshot, drafting || type === "issued")
  }

  /** 交付と取消の版では、直前の版を本文にした承認を確かめる。 */
  private static approve(
    previous: InvoiceSnapshot | null,
    next: InvoiceCommand,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "issued" && next.change.type !== "voided") return null
    const payload = previous && invoiceApprovalPayloadOf(previous)
    if (!payload || !approval?.matches(next.change.application_number, payload))
      return "invoice_approval_invalid" as const
    return {
      application_number: next.change.application_number,
      invoice_revision: payload.invoice_record_revision,
    }
  }
}
