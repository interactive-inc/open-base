import { purchaseFields } from "@open-base/core/commerce/purchase/lib/purchase-fields"
import { orderingInputRules } from "@open-base/core/commerce/purchase/lib/ordering/ordering-input-rules"
import { z } from "zod"

type PurchaseFields = Props
type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  purpose: string
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  contract: { id: string; revision: number } | null
  kind:
    | "goods"
    | "manufacturing"
    | "repair"
    | "transport"
    | "program"
    | "processing"
    | "information"
    | "service"
  currency: string
  lines: {
    description: string
    quantity: number
    unit: string | null
    unit_minor: number
    amount_minor: number
  }[]
  total_minor: number
  scale: {
    self_capital_yen: number | null
    self_employees: number | null
    supplier_capital_yen: number | null
    supplier_employees: number | null
    supplier_declared_on: string | null
    supplier_declaration: string | null
  }
  notice: {
    ordered_on: string
    buyer_name: string
    delivery_due_on: string | null
    delivery_place: string | null
    inspects: boolean
    inspection_due_on: string | null
    payment_due_on: string | null
    payment_method:
      | "bank_transfer"
      | "account_transfer"
      | "cash"
      | "electronic_record_claim"
      | "factoring"
      | "other"
      | null
    payment_note: string | null
    pending: {
      item:
        | "delivery_due_on"
        | "delivery_place"
        | "inspection_due_on"
        | "payment_due_on"
        | "payment_method"
      reason: string
      scheduled_on: string
    }[]
    delivery: "electronic" | "paper"
    notified_on: string
  } | null
  receipts: { received_on: string; note: string | null }[]
  inspections: { inspected_on: string; result: "accepted" | "rejected"; note: string | null }[]
  nonconformities: { notified_on: string; description: string }[]
  negotiations: {
    requested_on: string
    request: string
    responded_on: string | null
    response: string | null
    outcome: "accepted" | "partially_accepted" | "declined" | null
  }[]
  payment: {
    paid_on: string
    amount_minor: number
    method:
      | "bank_transfer"
      | "account_transfer"
      | "cash"
      | "electronic_record_claim"
      | "factoring"
      | "other"
    note: string | null
  } | null
  status: "accepted" | "requested" | "ordered" | "received" | "redo" | "cancelled"
  change:
    | { type: "requested" }
    | { type: "revised" }
    | { type: "ordered"; application_number: number }
    | { type: "amended"; agreed_on: string }
    | { type: "received" }
    | { type: "inspected" }
    | { type: "nonconformity_notified" }
    | { type: "negotiation_requested" }
    | { type: "negotiation_responded" }
    | { type: "paid" }
    | { type: "corrected" }
    | { type: "cancelled" }
  reason: string
}>
export type PurchaseCommand = Props
export type PurchaseNotice = NonNullable<PurchaseCommand["notice"]>

export class PurchaseChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly purpose
  readonly counterparty_id
  readonly counterparty_revision
  readonly counterparty_name
  readonly contract
  readonly kind
  readonly currency
  readonly lines
  readonly total_minor
  readonly scale
  readonly notice
  readonly receipts
  readonly inspections
  readonly nonconformities
  readonly negotiations
  readonly payment
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = PurchaseChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.purpose = value.purpose
    this.counterparty_id = value.counterparty_id
    this.counterparty_revision = value.counterparty_revision
    this.counterparty_name = value.counterparty_name
    this.contract = value.contract
    this.kind = value.kind
    this.currency = value.currency
    this.lines = value.lines
    this.total_minor = value.total_minor
    this.scale = value.scale
    this.notice = value.notice
    this.receipts = value.receipts
    this.inspections = value.inspections
    this.nonconformities = value.nonconformities
    this.negotiations = value.negotiations
    this.payment = value.payment
    this.status = value.status
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: purchaseFields.text,
    purpose: purchaseFields.note,
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: purchaseFields.text,
    contract: z
      .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
      .nullable(),
    kind: z.enum(orderingInputRules.PURCHASE_KINDS),
    currency: z.string().regex(/^[A-Z]{3}$/),
    lines: z.array(purchaseFields.line).min(1).max(50),
    total_minor: purchaseFields.money,
    scale: purchaseFields.scale,
    notice: purchaseFields.notice.nullable(),
    receipts: z.array(purchaseFields.receipt).max(20),
    inspections: z.array(purchaseFields.inspection).max(20),
    nonconformities: z.array(purchaseFields.nonconformity).max(20),
    negotiations: z.array(purchaseFields.negotiation).max(20),
    payment: purchaseFields.payment.nullable(),
    status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
    change: purchaseFields.change,
    reason: purchaseFields.note,
  })

  /** 受領と検査の記録から決まる進み具合。 */
  private static deliveryStatus(purchase: PurchaseFields) {
    const receipts = purchase.receipts
    const inspections = purchase.inspections

    if (receipts.length === 0) {
      return inspections.length === 0 ? "ordered" : null
    }

    if (receipts.length === inspections.length + 1) {
      return "received"
    }

    if (receipts.length !== inspections.length) {
      return null
    }

    return inspections.at(-1)?.result === "accepted" ? "accepted" : "redo"
  }

  private static deliveryInOrder(purchase: PurchaseFields) {
    const receipts = purchase.receipts
    const inspections = purchase.inspections
    const notice = purchase.notice

    return receipts.every((item, index) => {
      const checked = inspections[index]
      const next = receipts[index + 1]

      return (
        (notice === null || item.received_on >= notice.ordered_on) &&
        (checked === undefined || checked.inspected_on >= item.received_on) &&
        (next === undefined ||
          (checked !== undefined && next.received_on >= checked.inspected_on)) &&
        (next === undefined || checked?.result === "rejected")
      )
    })
  }

  private static readonly STATUS_BY_CHANGE = {
    requested: ["requested"],
    revised: ["requested"],
    ordered: ["ordered"],
    amended: ["ordered", "received", "redo", "accepted"],
    received: ["received"],
    inspected: ["redo", "accepted"],
    nonconformity_notified: ["accepted"],
    negotiation_requested: ["ordered", "received", "redo", "accepted"],
    negotiation_responded: ["ordered", "received", "redo", "accepted"],
    paid: ["ordered", "received", "redo", "accepted"],
    corrected: ["ordered", "received", "redo", "accepted"],
    cancelled: ["cancelled"],
  } as const satisfies Record<PurchaseFields["change"]["type"], readonly PurchaseFields["status"][]>

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `PurchaseEntity` が持つ。 */
  static isConsistent(this: void, purchase: PurchaseFields) {
    const status = purchase.status
    const notice = purchase.notice
    const receipts = purchase.receipts
    const payment = purchase.payment
    const allowed: readonly string[] = PurchaseChangeValue.STATUS_BY_CHANGE[purchase.change.type]
    const total = purchase.lines.reduce((sum, item) => sum + item.amount_minor, 0)

    const empty =
      receipts.length === 0 &&
      purchase.nonconformities.length === 0 &&
      purchase.negotiations.length === 0 &&
      payment === null

    const progress =
      status === "requested"
        ? notice === null && empty
        : status === "cancelled"
          ? receipts.length === 0 && purchase.inspections.length === 0 && payment === null
          : notice !== null &&
            PurchaseChangeValue.deliveryStatus(purchase) === status &&
            PurchaseChangeValue.deliveryInOrder(purchase)

    return (
      allowed.includes(status) &&
      Number.isSafeInteger(total) &&
      total === purchase.total_minor &&
      progress &&
      (status === "accepted" || purchase.nonconformities.length === 0) &&
      (payment === null || notice === null || payment.paid_on >= notice.ordered_on) &&
      purchase.negotiations.slice(0, -1).every((entry) => entry.responded_on !== null)
    )
  }

  static readonly schema = PurchaseChangeValue.fieldsSchema.refine(
    PurchaseChangeValue.isConsistent,
    "inconsistent purchase",
  )
}
