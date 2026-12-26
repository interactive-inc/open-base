import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty: { id: string; revision: number; name: string }
  received_on: string
  amount_minor: number
  method: "bank_transfer" | "cash" | "other"
  reference: string | null
  allocations: { invoice_id: string; amount_minor: number }[]
  status: "active" | "voided"
  change: { type: "recorded" } | { type: "reallocated" } | { type: "voided" }
  reason: string
}>

/**
 * 入金の一つの版。受け取った日、額、方法と、請求書ごとの消し込みを持つ。一部の入金は消し込む額を
 * 請求書の残りより少なくし、複数の請求書をまとめた入金は請求書ごとに分け、払い過ぎは消し込んでいない額
 * として残す。消し込みは版を足してやり直し、誤った記録は取り消す。送金と引き落としはしない。
 */
export class PaymentChangeValue {
  /** 暦の日付で持ち、時刻を持たない。 */
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  /** 一覧に一行で出すので、200字まで。 */
  private static readonly text = z.string().trim().min(1).max(200)
  /** 履歴に並べて読む文なので、1000字まで。 */
  private static readonly note = z.string().trim().min(1).max(1000)
  private static readonly positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
  private static readonly revision = z.number().int().min(1).max(2147483647)
  /** 取引先の識別子、版、名称を版に固定する。 */
  private static readonly counterpartyRef = z.strictObject({
    id: z.uuid().lowercase(),
    revision: PaymentChangeValue.revision,
    name: PaymentChangeValue.text,
  })
  /** 一件の入金を、交付した一枚の請求書に消し込む額。 */
  private static readonly allocation = z.strictObject({
    invoice_id: z.uuid(),
    amount_minor: PaymentChangeValue.positiveMinor,
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("recorded") }),
    z.strictObject({ type: z.literal("reallocated") }),
    z.strictObject({ type: z.literal("voided") }),
  ])

  private static readonly STATUS_OF = {
    recorded: "active",
    reallocated: "active",
    voided: "voided",
  } as const

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      counterparty: PaymentChangeValue.counterpartyRef,
      received_on: PaymentChangeValue.date,
      amount_minor: PaymentChangeValue.positiveMinor,
      method: z.enum(["bank_transfer", "cash", "other"]),
      reference: PaymentChangeValue.text.nullable(),
      allocations: z.array(PaymentChangeValue.allocation),
      status: z.enum(["active", "voided"]),
      change: PaymentChangeValue.change,
      reason: PaymentChangeValue.note,
    })
    .refine((value) => PaymentChangeValue.isConsistent(value), "inconsistent invoice payment")

  readonly id
  readonly expected_revision
  readonly counterparty
  readonly received_on
  readonly amount_minor
  readonly method
  readonly reference
  readonly allocations
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = PaymentChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.counterparty = fields.counterparty
    this.received_on = fields.received_on
    this.amount_minor = fields.amount_minor
    this.method = fields.method
    this.reference = fields.reference
    this.allocations = fields.allocations
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  /** 一つの版の中で成り立つ規則。消し込む額の合計は入金の額を超えず、取り消した入金は消し込まない。 */
  static isConsistent(this: void, payment: Props) {
    const ids = payment.allocations.map((allocation) => allocation.invoice_id)

    return (
      new Set(ids).size === ids.length &&
      PaymentChangeValue.totalOf(payment.allocations) <= BigInt(payment.amount_minor) &&
      (payment.status === "active" || payment.allocations.length === 0) &&
      PaymentChangeValue.STATUS_OF[payment.change.type] === payment.status
    )
  }

  /** 請求書に消し込んだ額の合計。 */
  get allocatedMinor() {
    return Number(PaymentChangeValue.totalOf(this.allocations))
  }

  /** 消し込んでいない額。払い過ぎか、まだ消し込む先を決めていない入金。 */
  get unappliedMinor() {
    return this.amount_minor - this.allocatedMinor
  }

  /** 受け取った事実が前の版と同じか。版を足して変えられるのは消し込みだけ。 */
  hasSameReceipt(other: PaymentChangeValue) {
    return (
      this.counterparty.id === other.counterparty.id &&
      this.counterparty.revision === other.counterparty.revision &&
      this.counterparty.name === other.counterparty.name &&
      this.received_on === other.received_on &&
      this.amount_minor === other.amount_minor &&
      this.method === other.method &&
      this.reference === other.reference
    )
  }

  /** 数のまま足すと上限に近い額で丸められるため、BigIntで足す。 */
  private static totalOf(allocations: Props["allocations"]) {
    return allocations.reduce((sum, allocation) => sum + BigInt(allocation.amount_minor), 0n)
  }
}
