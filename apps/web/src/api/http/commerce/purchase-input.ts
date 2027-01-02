import { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import { z } from "zod"

/**
 * 取引の類型。`goods` は委託ではない物品の購入。残りは委託で、取適法の資本金と従業員数の基準は
 * `manufacturing` から `processing` までと、`information` と `service` で分かれる。
 */
const PURCHASE_KINDS = [
  "goods",
  "manufacturing",
  "repair",
  "transport",
  "program",
  "processing",
  "information",
  "service",
] as const

/** 決められないときに理由と予定の日を記録できる明示事項。 */
const NOTICE_ITEMS = [
  "delivery_due_on",
  "delivery_place",
  "inspection_due_on",
  "payment_due_on",
  "payment_method",
] as const

const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const count = z.number().int().nonnegative()

/** 支払いの手段。手形は選べない。 */
const PAYMENT_METHODS = [
  "bank_transfer",
  "account_transfer",
  "cash",
  "electronic_record_claim",
  "factoring",
  "other",
] as const

const line = z
  .strictObject({
    description: text,
    quantity: z.number().int().positive(),
    unit: z.string().trim().min(1).max(50).nullable(),
    unit_minor: money,
    amount_minor: money,
    /** 費用を負担する案件と部門。 */
    project_id: z.uuid().lowercase().optional(),
    organization_id: z.uuid().lowercase().optional(),
    /** 入庫する在庫の品目。 */
    item_id: z.uuid().lowercase().optional(),
    /** 仕訳の下書きに使う消費税の区分。 */
    tax_category: z
      .string()
      .regex(/^[a-z][a-z_]{0,39}$/)
      .optional(),
  })
  .refine(
    (item) =>
      Number.isSafeInteger(item.quantity * item.unit_minor) &&
      item.quantity * item.unit_minor === item.amount_minor,
    "invalid line amount",
  )

const freelanceParty = z
  .strictObject({
    form: z.enum(["individual", "corporation"]),
    officers: z.number().int().nonnegative(),
    uses_employees: z.boolean(),
    evidence_revision: z.string().trim().min(1).max(200),
  })
  .refine((party) => (party.form === "individual" ? party.officers === 0 : party.officers >= 1))

/** 取適法とフリーランス法の判定に使う規模。取引先の値は申告の日と方法とともに持つ。 */
const scale = z
  .strictObject({
    self_capital_yen: money.nullable(),
    freelance: z.strictObject({ self: freelanceParty, supplier: freelanceParty }).optional(),
    self_employees: count.nullable(),
    supplier_capital_yen: money.nullable(),
    supplier_employees: count.nullable(),
    supplier_declared_on: date.nullable(),
    supplier_declaration: z.string().trim().min(1).max(500).nullable(),
  })
  .refine(
    (value) =>
      (!value.freelance &&
        value.supplier_capital_yen === null &&
        value.supplier_employees === null) ||
      (value.supplier_declared_on !== null && value.supplier_declaration !== null),
    "supplier declaration required",
  )

const pending = z.strictObject({
  item: z.enum(NOTICE_ITEMS),
  reason: note,
  scheduled_on: date,
})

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

const receipt = z.strictObject({
  received_on: date,
  /** 発注明細の順に今回受領した数量。省いた場合は全量を一度に受領する。 */
  quantities: z.array(z.number().int().nonnegative()).optional(),
  note: note.nullable(),
})
const inspection = z
  .strictObject({
    inspected_on: date,
    result: z.enum(["accepted", "rejected"]),
    note: note.nullable(),
  })
  .refine((value) => value.result === "accepted" || value.note !== null, "rejection reason")
const nonconformity = z.strictObject({
  notified_on: date,
  description: note,
})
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
const paymentPart = z.strictObject({
  paid_on: date,
  amount_minor: money,
  method: z.enum(PAYMENT_METHODS),
  note: note.nullable(),
})
const payment = paymentPart.extend({ parts: z.array(paymentPart).min(1).optional() })
const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("requested") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("ordered"),
    /** 依頼の承認の申請番号。承認を省いて発注するなら null。 */
    application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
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
export const purchaseInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    purpose: note,
    counterparty_id: z.uuid().lowercase(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: text,
    /** 発注書の宛先の、社外の人物。 */
    recipient_person_id: z.uuid().lowercase().optional(),
    contract: z
      .strictObject({ id: z.uuid().lowercase(), revision: z.number().int().min(1).max(2147483647) })
      .nullable(),
    kind: z.enum(PURCHASE_KINDS),
    currency: z.string().regex(/^[A-Z]{3}$/),
    lines: z.array(line).min(1),
    total_minor: money,
    scale,
    notice: notice.nullable(),
    receipts: z.array(receipt),
    inspections: z.array(inspection),
    nonconformities: z.array(nonconformity),
    negotiations: z.array(negotiation),
    payment: payment.nullable(),
    status: z.enum(["requested", "ordered", "received", "redo", "accepted", "cancelled"]),
    change,
    reason: note,
  })
  .refine(PurchaseChangeValue.isConsistent, "inconsistent purchase")
