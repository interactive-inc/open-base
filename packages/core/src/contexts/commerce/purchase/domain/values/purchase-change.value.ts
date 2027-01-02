import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  purpose: string
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  /** 発注書の宛先の、社外の人物。 */
  recipient_person_id?: string | undefined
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
    /** 費用を負担する案件と部門。社内の区分なので、取引先へ示す発注の内容には入れない。 */
    project_id?: string | undefined
    organization_id?: string | undefined
    /** 入庫する在庫の品目。数量と単位は品目の最小の単位で書く。 */
    item_id?: string | undefined
    /** 仕訳の下書きに使う消費税の区分。付けるときは金額を税込で書く。 */
    tax_category?: string | undefined
  }[]
  total_minor: number
  scale: {
    self_capital_yen: number | null
    freelance?: {
      self: {
        form: "individual" | "corporation"
        officers: number
        uses_employees: boolean
        evidence_revision: string
      }
      supplier: {
        form: "individual" | "corporation"
        officers: number
        uses_employees: boolean
        evidence_revision: string
      }
    }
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
  receipts: { received_on: string; note: string | null; quantities?: number[] | undefined }[]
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
    parts?:
      | {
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
        }[]
      | undefined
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
    /** `application_number` は依頼の承認の申請番号。承認を省いて発注するなら null。 */
    | { type: "ordered"; application_number: number | null }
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

/** 一覧と帳票に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)
/** 履歴に並べて読む文なので、1000字まで。 */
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
    /** 数量の横に出す単位の名前なので、50字まで。 */
    unit: z.string().trim().min(1).max(50).nullable(),
    unit_minor: money,
    amount_minor: money,
    project_id: z.uuid().lowercase().optional(),
    organization_id: z.uuid().lowercase().optional(),
    item_id: z.uuid().lowercase().optional(),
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
    /** 申告を受けた方法を一文で書くので、500字まで。 */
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

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    purpose: note,
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: text,
    /** 空の値で補わずに省いたままにする。補うと、出してある申請の本文と合わなくなる。 */
    recipient_person_id: z.uuid().optional(),
    contract: z
      .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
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
  .refine((value) => PurchaseChangeValue.isConsistent(value), "inconsistent purchase")

/** 購買の一つの版。依頼、発注、納品、検収、協議、支払の記録、訂正、取消を `change` で区別する。 */
export class PurchaseChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly purpose
  readonly counterparty_id
  readonly counterparty_revision
  readonly counterparty_name
  readonly recipient_person_id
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
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.purpose = value.purpose
    this.counterparty_id = value.counterparty_id
    this.counterparty_revision = value.counterparty_revision
    this.counterparty_name = value.counterparty_name
    this.recipient_person_id = value.recipient_person_id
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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 取引先と合意した明細。費用を負担する案件や部門など、社内の区分を除く。 */
  get agreedLines() {
    return this.lines.map((item) =>
      omitKeys(item, ["project_id", "organization_id", "item_id", "tax_category"]),
    )
  }

  /** 前の版の明細が指していなかった、案件、部門、在庫の品目。最初の版では全て。 */
  referencesAddedTo(previous: PurchaseChangeValue | null) {
    const added = (key: "project_id" | "organization_id" | "item_id") => {
      const known = new Set(previous?.lines.map((item) => item[key]))

      return [...new Set(this.lines.flatMap((item) => item[key] ?? []))].filter(
        (id) => !known.has(id),
      )
    }

    return {
      projects: added("project_id"),
      organizations: added("organization_id"),
      items: added("item_id"),
    }
  }

  /** 取引先へ示す発注の内容。ハッシュを版に固定し、示した書面やデータと照合できるようにする。発注していなければ null。 */
  get noticeDocument() {
    if (this.notice === null) {
      return null
    }

    return JSON.stringify({
      purchase_id: this.id,
      name: this.name,
      counterparty_id: this.counterparty_id,
      counterparty_name: this.counterparty_name,
      kind: this.kind,
      currency: this.currency,
      lines: this.agreedLines,
      total_minor: this.total_minor,
      notice: this.notice,
    })
  }

  /** 申請の本文にする依頼の内容。依頼中の版だけが申請に回せる。 */
  get approvalPayload() {
    if (this.status !== "requested") {
      return null
    }

    return {
      purchase_id: this.id,
      purchase_revision: this.revision,
      purchase_terms: JSON.stringify({
        name: this.name,
        purpose: this.purpose,
        counterparty_id: this.counterparty_id,
        counterparty_revision: this.counterparty_revision,
        counterparty_name: this.counterparty_name,
        recipient_person_id: this.recipient_person_id,
        contract: this.contract,
        kind: this.kind,
        lines: this.lines,
      }),
      currency: this.currency,
      total_minor: this.total_minor,
    }
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: PurchaseChangeValue) {
    return sameJson(this, other)
  }

  /** 検収済みの数量を控除する。不合格の受領は再度受け取れる。 */
  private static remaining(purchase: Props) {
    const left = purchase.lines.map((line) => line.quantity)

    for (const index of purchase.receipts.keys()) {
      const quantities =
        purchase.receipts[index]!.quantities ?? purchase.lines.map((line) => line.quantity)

      if (quantities.length !== left.length || !quantities.some((amount) => amount > 0)) {
        return null
      }

      const accepted = purchase.inspections[index]?.result === "accepted"

      for (const line of quantities.keys()) {
        const amount = quantities[line]!

        if (amount > left[line]!) {
          return null
        }

        if (accepted) {
          left[line] = left[line]! - amount
        }
      }
    }

    return left
  }

  get remainingQuantities() {
    return PurchaseChangeValue.remaining(this)
  }

  /** 受領と検査の記録から決まる進み具合。 */
  private static deliveryStatus(purchase: Props) {
    if (purchase.receipts.length === 0) {
      return purchase.inspections.length === 0 ? "ordered" : null
    }

    const left = PurchaseChangeValue.remaining(purchase)

    if (!left) {
      return null
    }

    if (purchase.receipts.length === purchase.inspections.length + 1) {
      return "received"
    }

    if (purchase.receipts.length !== purchase.inspections.length) {
      return null
    }

    if (purchase.inspections.at(-1)?.result === "rejected") {
      return "redo"
    }

    return left.some((remaining) => remaining > 0) ? "received" : "accepted"
  }

  private static deliveryInOrder(purchase: Props) {
    return purchase.receipts.every((item, index) => {
      const checked = purchase.inspections[index]
      const next = purchase.receipts[index + 1]

      return (
        (purchase.notice === null || item.received_on >= purchase.notice.ordered_on) &&
        (checked === undefined || checked.inspected_on >= item.received_on) &&
        (next === undefined || (checked !== undefined && next.received_on >= checked.inspected_on))
      )
    })
  }

  private static readonly STATUS_BY_CHANGE = {
    requested: ["requested"],
    revised: ["requested"],
    ordered: ["ordered"],
    amended: ["ordered", "received", "redo", "accepted"],
    received: ["received"],
    inspected: ["received", "redo", "accepted"],
    nonconformity_notified: ["accepted"],
    negotiation_requested: ["ordered", "received", "redo", "accepted"],
    negotiation_responded: ["ordered", "received", "redo", "accepted"],
    paid: ["ordered", "received", "redo", "accepted"],
    corrected: ["ordered", "received", "redo", "accepted"],
    cancelled: ["cancelled"],
  } as const satisfies Record<Props["change"]["type"], readonly Props["status"][]>

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `PurchaseEntity` が持つ。 */
  static isConsistent(this: void, purchase: Props) {
    const allowed: readonly string[] = PurchaseChangeValue.STATUS_BY_CHANGE[purchase.change.type]
    const total = purchase.lines.reduce((sum, item) => sum + item.amount_minor, 0)

    const empty =
      purchase.receipts.length === 0 &&
      purchase.inspections.length === 0 &&
      purchase.nonconformities.length === 0 &&
      purchase.negotiations.length === 0 &&
      purchase.payment === null

    const progress =
      purchase.status === "requested"
        ? purchase.notice === null && empty
        : purchase.status === "cancelled"
          ? purchase.receipts.length === 0 &&
            purchase.inspections.length === 0 &&
            purchase.payment === null
          : purchase.notice !== null &&
            PurchaseChangeValue.deliveryStatus(purchase) === purchase.status &&
            PurchaseChangeValue.deliveryInOrder(purchase)

    const parts = purchase.payment?.parts

    if (parts && purchase.payment) {
      const last = parts.at(-1)

      if (
        !last ||
        last.paid_on !== purchase.payment.paid_on ||
        last.method !== purchase.payment.method ||
        purchase.payment.amount_minor > purchase.total_minor ||
        parts.some(
          (part, index) =>
            part.amount_minor <= 0 ||
            part.paid_on < (parts[index - 1]?.paid_on ?? purchase.notice?.ordered_on ?? ""),
        ) ||
        parts.reduce((sum, part) => sum + BigInt(part.amount_minor), 0n) !==
          BigInt(purchase.payment.amount_minor)
      ) {
        return false
      }
    }

    return (
      allowed.includes(purchase.status) &&
      Number.isSafeInteger(total) &&
      total === purchase.total_minor &&
      progress &&
      (purchase.status === "accepted" || purchase.nonconformities.length === 0) &&
      (purchase.payment === null ||
        purchase.notice === null ||
        purchase.payment.paid_on >= purchase.notice.ordered_on) &&
      purchase.negotiations.slice(0, -1).every((entry) => entry.responded_on !== null)
    )
  }
}
