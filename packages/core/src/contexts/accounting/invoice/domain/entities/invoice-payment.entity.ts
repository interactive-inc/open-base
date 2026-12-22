import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"

const derivedSchema = z.strictObject({
  allocated_minor: invoiceFieldRules.minorSchema,
  unapplied_minor: invoiceFieldRules.minorSchema,
})
type Derived = z.infer<typeof derivedSchema>
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const invoicePaymentSnapshotSchema = PaymentChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(PaymentChangeValue.isConsistent, "inconsistent invoice payment")
export type InvoicePaymentSnapshot = PaymentChangeValue & Derived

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

/** 受け取った事実は変えない。版を足して変えられるのは消し込みだけ。 */
function keepsReceipt(previous: PaymentChangeValue, next: PaymentChangeValue) {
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

type Props = Readonly<{
  id: string
  expectedRevision: number
  counterparty: { id: string; revision: number; name: string }
  receivedOn: string
  amountMinor: number
  method: "bank_transfer" | "cash" | "other"
  reference: string | null
  allocations: { invoice_id: string; amount_minor: number }[]
  status: "active" | "voided"
  change: { type: "recorded" } | { type: "reallocated" } | { type: "voided" }
  reason: string
  allocatedMinor: number
  unappliedMinor: number
  checksCounterparty: boolean
}>

/**
 * 入金の版。記録した入金は、受け取った日、額、方法を変えず、消し込みだけを版を足してやり直す。
 * 取り消した入金には版を足さない。消し込む先は同じ相手に交付して取り消していない請求書で、
 * 請求書ごとの残りを超えて消し込まない。
 */
export class InvoicePaymentEntity {
  readonly id
  readonly expectedRevision
  readonly counterparty
  readonly receivedOn
  readonly amountMinor
  readonly method
  readonly reference
  readonly allocations
  readonly status
  readonly change
  readonly reason
  readonly allocatedMinor
  readonly unappliedMinor
  readonly checksCounterparty

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.counterparty = props.counterparty
    this.receivedOn = props.receivedOn
    this.amountMinor = props.amountMinor
    this.method = props.method
    this.reference = props.reference
    this.allocations = props.allocations
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    this.allocatedMinor = props.allocatedMinor
    this.unappliedMinor = props.unappliedMinor
    this.checksCounterparty = props.checksCounterparty
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      counterparty: this.counterparty,
      received_on: this.receivedOn,
      amount_minor: this.amountMinor,
      method: this.method,
      reference: this.reference,
      allocations: this.allocations,
      status: this.status,
      change: this.change,
      reason: this.reason,
      allocated_minor: this.allocatedMinor,
      unapplied_minor: this.unappliedMinor,
    }
  }

  /** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
  static commandOf(snapshot: InvoicePaymentSnapshot): Readonly<PaymentChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return PaymentChangeValue.schema.parse(Object.fromEntries(entries))
  }

  static change(
    previous: InvoicePaymentSnapshot | null,
    input: PaymentChangeValue,
    targets: readonly InvoiceReceivableTarget[],
  ): InvoicePaymentEntity | ConflictError {
    const next = new PaymentChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("invoice_payment_revision_conflict")
    }

    if (previous?.status === "voided") {
      return new ConflictError("invoice_payment_final")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_invoice_payment_transition")
    }

    const allowed = previous
      ? next.change.type !== "recorded" &&
        keepsReceipt(InvoicePaymentEntity.commandOf(previous), next)
      : next.change.type === "recorded"

    if (!allowed) {
      return new ConflictError("invalid_invoice_payment_transition")
    }

    for (const allocation of next.allocations) {
      const target = targets.find((item) => item.id === allocation.invoice_id)

      if (
        !target ||
        target.kind !== "invoice" ||
        target.status !== "issued" ||
        target.counterparty_id !== next.counterparty.id
      ) {
        return new ConflictError("invoice_allocation_invalid")
      }

      if (allocation.amount_minor > target.outstanding_minor) {
        return new ConflictError("invoice_overallocated")
      }
    }

    const allocated = invoiceFieldRules.sumMinor(
      next.allocations.map((allocation) => allocation.amount_minor),
    )

    const snapshot = invoicePaymentSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      counterparty: next.counterparty,
      received_on: next.received_on,
      amount_minor: next.amount_minor,
      method: next.method,
      reference: next.reference,
      allocations: next.allocations,
      status: next.status,
      change: next.change,
      reason: next.reason,
      allocated_minor: Number(allocated),
      unapplied_minor: next.amount_minor - Number(allocated),
    })

    return new InvoicePaymentEntity({
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      counterparty: snapshot.counterparty,
      receivedOn: snapshot.received_on,
      amountMinor: snapshot.amount_minor,
      method: snapshot.method,
      reference: snapshot.reference,
      allocations: snapshot.allocations,
      status: snapshot.status,
      change: snapshot.change,
      reason: snapshot.reason,
      allocatedMinor: snapshot.allocated_minor,
      unappliedMinor: snapshot.unapplied_minor,
      checksCounterparty: next.change.type === "recorded",
    })
  }
}
