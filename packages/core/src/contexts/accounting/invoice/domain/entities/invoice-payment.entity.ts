import { z } from "zod"
import {
  invoicePaymentCommandSchema,
  invoicePaymentFieldsSchema,
  isConsistentInvoicePayment,
  type InvoicePaymentCommand,
} from "@open-base/core/accounting/invoice/domain/payment-command"
import {
  invoiceMinorSchema,
  sumMinor,
} from "@open-base/core/accounting/invoice/domain/schemas/invoice-field.schema"

const derivedSchema = z.strictObject({
  allocated_minor: invoiceMinorSchema,
  unapplied_minor: invoiceMinorSchema,
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const invoicePaymentSnapshotSchema = invoicePaymentFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isConsistentInvoicePayment, "inconsistent invoice payment")
export type InvoicePaymentSnapshot = InvoicePaymentCommand & Derived

/**
 * 消し込む先の請求書の今の状態。`outstanding_minor` は、税込の額から交付した返還の請求書と、
 * この入金を除く入金の今の消し込みを引いた残り。照合だけに使い、利用者には返さない。
 */
export type InvoiceReceivableTarget = Readonly<{
  id: string
  kind: "invoice" | "return"
  status: "draft" | "issued" | "voided" | "discarded"
  counterparty_id: string
  outstanding_minor: number
}>

export type InvoicePaymentFailure =
  | "invoice_payment_revision_conflict"
  | "invoice_payment_final"
  | "invalid_invoice_payment_transition"
  | "invoice_allocation_invalid"
  | "invoice_overallocated"

/** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
export function invoicePaymentCommandOf(snapshot: InvoicePaymentSnapshot): InvoicePaymentCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return invoicePaymentCommandSchema.parse(Object.fromEntries(entries))
}

/** 受け取った事実は変えない。版を足して変えられるのは消し込みだけ。 */
function keepsReceipt(previous: InvoicePaymentCommand, next: InvoicePaymentCommand) {
  return (
    previous.counterparty.id === next.counterparty.id &&
    previous.counterparty.revision === next.counterparty.revision &&
    previous.counterparty.name === next.counterparty.name &&
    previous.received_on === next.received_on &&
    previous.amount_minor === next.amount_minor &&
    previous.method === next.method &&
    previous.reference === next.reference
  )
}

/**
 * 入金の版。記録した入金は、受け取った日、額、方法を変えず、消し込みだけを版を足してやり直す。
 * 取り消した入金には版を足さない。消し込む先は同じ相手に交付して取り消していない請求書で、
 * 請求書ごとの残りを超えて消し込まない。
 */
export class InvoicePaymentEntity {
  private constructor(
    readonly snapshot: Readonly<InvoicePaymentSnapshot>,
    /** 取引先の版と名称を、版の追記と同じバッチで確かめるか。 */
    readonly checksCounterparty: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: InvoicePaymentSnapshot | null,
    input: InvoicePaymentCommand,
    targets: readonly InvoiceReceivableTarget[],
  ): InvoicePaymentEntity | InvoicePaymentFailure {
    const next = invoicePaymentCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "invoice_payment_revision_conflict"
    if (previous?.status === "voided") return "invoice_payment_final"
    if (previous && previous.id !== next.id) return "invalid_invoice_payment_transition"
    const allowed = previous
      ? next.change.type !== "recorded" && keepsReceipt(invoicePaymentCommandOf(previous), next)
      : next.change.type === "recorded"
    if (!allowed) return "invalid_invoice_payment_transition"
    for (const allocation of next.allocations) {
      const target = targets.find((item) => item.id === allocation.invoice_id)
      if (
        !target ||
        target.kind !== "invoice" ||
        target.status !== "issued" ||
        target.counterparty_id !== next.counterparty.id
      )
        return "invoice_allocation_invalid"
      if (allocation.amount_minor > target.outstanding_minor) return "invoice_overallocated"
    }
    const allocated = sumMinor(next.allocations.map((allocation) => allocation.amount_minor))
    const snapshot = invoicePaymentSnapshotSchema.parse({
      ...next,
      allocated_minor: Number(allocated),
      unapplied_minor: next.amount_minor - Number(allocated),
    })
    return new InvoicePaymentEntity(snapshot, next.change.type === "recorded")
  }
}
