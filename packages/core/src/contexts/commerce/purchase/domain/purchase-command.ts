import { z } from "zod"

const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const count = z.number().int().nonnegative().max(100_000_000)

/**
 * 取引の類型。`goods` は委託ではない物品の購入。残りは委託で、取適法の資本金と従業員数の基準は
 * `manufacturing` から `processing` までと、`information` と `service` で分かれる。
 */
export const PURCHASE_KINDS = [
  "goods",
  "manufacturing",
  "repair",
  "transport",
  "program",
  "processing",
  "information",
  "service",
] as const
export type PurchaseKind = (typeof PURCHASE_KINDS)[number]

/** 支払いの手段。手形は選べない。 */
export const PAYMENT_METHODS = [
  "bank_transfer",
  "account_transfer",
  "cash",
  "electronic_record_claim",
  "factoring",
  "other",
] as const

/** 決められないときに理由と予定の日を記録できる明示事項。 */
export const NOTICE_ITEMS = [
  "delivery_due_on",
  "delivery_place",
  "inspection_due_on",
  "payment_due_on",
  "payment_method",
] as const
export type NoticeItem = (typeof NOTICE_ITEMS)[number]

const line = z
  .strictObject({
    description: text,
    quantity: z.number().int().positive().max(1_000_000),
    unit: z.string().trim().min(1).max(50).nullable(),
    unit_minor: money,
    amount_minor: money,
  })
  .refine(
    (item) =>
      Number.isSafeInteger(item.quantity * item.unit_minor) &&
      item.quantity * item.unit_minor === item.amount_minor,
    "invalid line amount",
  )

/** 取適法とフリーランス法の判定に使う規模。取引先の値は申告の日と方法とともに持つ。 */
const scale = z
  .strictObject({
    self_capital_yen: money.nullable(),
    self_employees: count.nullable(),
    supplier_capital_yen: money.nullable(),
    supplier_employees: count.nullable(),
    supplier_declared_on: date.nullable(),
    supplier_declaration: z.string().trim().min(1).max(500).nullable(),
  })
  .refine(
    (value) =>
      (value.supplier_capital_yen === null && value.supplier_employees === null) ||
      (value.supplier_declared_on !== null && value.supplier_declaration !== null),
    "supplier declaration required",
  )

const pending = z.strictObject({ item: z.enum(NOTICE_ITEMS), reason: note, scheduled_on: date })

/** 発注したときに取引先へ示す明示事項。 */
const notice = z
  .strictObject({
    ordered_on: date,
    buyer_name: text,
    delivery_due_on: date.nullable(),
    delivery_place: text.nullable(),
    inspects: z.boolean(),
    inspection_due_on: date.nullable(),
    payment_due_on: date.nullable(),
    payment_method: z.enum(PAYMENT_METHODS).nullable(),
    payment_note: note.nullable(),
    pending: z.array(pending).max(NOTICE_ITEMS.length),
    delivery: z.enum(["electronic", "paper"]),
    notified_on: date,
  })
  .refine((value) => {
    const items = value.pending.map((entry) => entry.item)
    const after = (day: string | null) => day === null || day >= value.ordered_on
    return (
      new Set(items).size === items.length &&
      value.pending.every((entry) => value[entry.item] === null) &&
      value.pending.every((entry) => entry.scheduled_on >= value.ordered_on) &&
      (value.inspects ||
        (value.inspection_due_on === null && !items.includes("inspection_due_on"))) &&
      after(value.delivery_due_on) &&
      after(value.payment_due_on) &&
      value.notified_on >= value.ordered_on &&
      (value.inspection_due_on === null ||
        value.delivery_due_on === null ||
        value.inspection_due_on >= value.delivery_due_on)
    )
  }, "inconsistent notice")

const receipt = z.strictObject({ received_on: date, note: note.nullable() })
const inspection = z
  .strictObject({
    inspected_on: date,
    result: z.enum(["accepted", "rejected"]),
    note: note.nullable(),
  })
  .refine((value) => value.result === "accepted" || value.note !== null, "rejection reason")
const nonconformity = z.strictObject({ notified_on: date, description: note })
const negotiation = z
  .strictObject({
    requested_on: date,
    request: note,
    responded_on: date.nullable(),
    response: note.nullable(),
    outcome: z.enum(["accepted", "partially_accepted", "declined"]).nullable(),
  })
  .refine(
    (value) =>
      value.responded_on === null
        ? value.response === null && value.outcome === null
        : value.response !== null &&
          value.outcome !== null &&
          value.responded_on >= value.requested_on,
    "inconsistent negotiation",
  )
const payment = z.strictObject({
  paid_on: date,
  amount_minor: money,
  method: z.enum(PAYMENT_METHODS),
  note: note.nullable(),
})
const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("requested") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("ordered"),
    application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  }),
  z.strictObject({ type: z.literal("amended"), agreed_on: date }),
  z.strictObject({ type: z.literal("received") }),
  z.strictObject({ type: z.literal("inspected") }),
  z.strictObject({ type: z.literal("nonconformity_notified") }),
  z.strictObject({ type: z.literal("negotiation_requested") }),
  z.strictObject({ type: z.literal("negotiation_responded") }),
  z.strictObject({ type: z.literal("paid") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("cancelled") }),
])

/** 購買の一つの版。依頼、発注、納品、検収、協議、支払の記録、訂正、取消を `change` で区別する。 */
export const purchaseFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: text,
  purpose: note,
  counterparty_id: z.uuid(),
  counterparty_revision: z.number().int().min(1).max(2147483647),
  counterparty_name: text,
  contract: z
    .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
    .nullable(),
  kind: z.enum(PURCHASE_KINDS),
  currency: z.string().regex(/^[A-Z]{3}$/),
  lines: z.array(line).min(1).max(50),
  total_minor: money,
  scale,
  notice: notice.nullable(),
  receipts: z.array(receipt).max(20),
  inspections: z.array(inspection).max(20),
  nonconformities: z.array(nonconformity).max(20),
  negotiations: z.array(negotiation).max(20),
  payment: payment.nullable(),
  status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
  change,
  reason: note,
})
type PurchaseFields = z.infer<typeof purchaseFieldsSchema>

/** 受領と検査の記録から決まる進み具合。 */
function deliveryStatus(purchase: PurchaseFields) {
  const { receipts, inspections } = purchase
  if (receipts.length === 0) return inspections.length === 0 ? "ordered" : null
  if (receipts.length === inspections.length + 1) return "received"
  if (receipts.length !== inspections.length) return null
  return inspections.at(-1)?.result === "accepted" ? "accepted" : "redo"
}

function deliveryInOrder(purchase: PurchaseFields) {
  const { receipts, inspections, notice } = purchase
  return receipts.every((item, index) => {
    const checked = inspections[index]
    const next = receipts[index + 1]
    return (
      (notice === null || item.received_on >= notice.ordered_on) &&
      (checked === undefined || checked.inspected_on >= item.received_on) &&
      (next === undefined || (checked !== undefined && next.received_on >= checked.inspected_on)) &&
      (next === undefined || checked?.result === "rejected")
    )
  })
}

const STATUS_BY_CHANGE = {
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
export function isConsistentPurchase(purchase: PurchaseFields) {
  const { status, notice, receipts, payment } = purchase
  const allowed: readonly string[] = STATUS_BY_CHANGE[purchase.change.type]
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
        : notice !== null && deliveryStatus(purchase) === status && deliveryInOrder(purchase)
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

export const purchaseCommandSchema = purchaseFieldsSchema.refine(
  isConsistentPurchase,
  "inconsistent purchase",
)
export type PurchaseCommand = z.infer<typeof purchaseCommandSchema>
export type PurchaseNotice = NonNullable<PurchaseCommand["notice"]>
