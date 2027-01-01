import { z } from "zod"
import { addMonths, omitKeys, sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "invoice" | "return"
  /** 会社が請求書に付ける番号。交付の順に振る連番とは別の番号で、付けないなら省く。 */
  number?: string | undefined
  /** 一回に一枚だけ請求する。下書きに指定した予定の版と回を交付まで固定する。 */
  billing_plan?: { id: string; revision: number; line: number } | undefined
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
  issued_on: string
  due_on: string | null
  price_basis: "inclusive" | "exclusive"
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
    order_start?: number | undefined
  }[]
  note: string | null
  status: "draft" | "voided" | "issued" | "discarded"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | {
        type: "issued"
        application_number: number
        copy?: { sha256: string; byte_size: number } | undefined
      }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  contact: { id: string; revision: number } | null
}>

/**
 * 請求書の一つの版。`kind` が `invoice` なら適格請求書、`return` なら返品や値引きの返還の請求書。
 * `original` は、返還の請求書では交付した元の請求書を、請求書では取り消した請求書を修正して交付し直す
 * ときの元の請求書を指す。下書きを足し、訂正し、承認を受けた版を交付するか、下書きを取り消す。
 * 交付した請求書は承認を受けて取り消す。`contact` は送る相手の連絡先の版で、交付した版から変えない。
 */
export class InvoiceChangeValue {
  /** 暦の日付で持ち、時刻を持たない。 */
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  /** 帳票に一行で出すので、200字まで。 */
  private static readonly text = z.string().trim().min(1).max(200)
  /** 帳票の備考と履歴に出す文なので、1000字まで。 */
  private static readonly note = z.string().trim().min(1).max(1000)
  private static readonly minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
  private static readonly revision = z.number().int().min(1).max(2147483647)
  /** Systemの申請と判断の番号。承認を受けた申請だけを交付と取消の版に使う。 */
  private static readonly applicationNumber = z.number().int().positive().max(2147483647)
  /** 取引先の識別子、版、名称を版に固定する。 */
  private static readonly counterpartyRef = z.strictObject({
    id: z.uuid().lowercase(),
    revision: InvoiceChangeValue.revision,
    name: InvoiceChangeValue.text,
  })
  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  /**
   * 明細の消費税の区分と、税率を選ぶ取引の日付。区分と日付の根拠の値は消費税の公開操作が検証する。
   * ここでは形だけを確かめる。
   */
  private static readonly lineTax = z.strictObject({
    category: InvoiceChangeValue.token,
    taxed_on: InvoiceChangeValue.date,
    date_basis: InvoiceChangeValue.token,
    transitional: z.record(InvoiceChangeValue.token, z.string().min(1).max(40)).nullable(),
  })

  /**
   * 請求書の一行。取引の内容、数量、単価、値引きと、その差の金額を持つ。金額は税抜か税込かを請求書の
   * `price_basis` で決める。`order_line` は受注の明細の番号（1から）で、受注から作る請求書だけが持つ。
   */
  private static readonly line = z
    .strictObject({
      description: InvoiceChangeValue.text,
      quantity: z.number().int().positive(),
      unit_minor: InvoiceChangeValue.minor,
      discount_minor: InvoiceChangeValue.minor,
      amount_minor: InvoiceChangeValue.minor,
      tax: InvoiceChangeValue.lineTax,
      order_line: z.number().int().min(1).nullable(),
      order_start: z.number().int().positive().optional(),
    })
    .refine(
      (line) =>
        BigInt(line.quantity) * BigInt(line.unit_minor) - BigInt(line.discount_minor) ===
        BigInt(line.amount_minor),
      "invoice line amount mismatch",
    )

  /**
   * 請求書の元になった取引。受注は明細の番号で、契約は版と請求する期間で指す。どちらも各台帳の公開操作で、
   * 版の追記と同じバッチで確かめる。
   */
  private static readonly basis = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("order"), order_id: z.uuid() }),
    z.strictObject({
      type: z.literal("contract"),
      contract_id: z.uuid(),
      contract_revision: InvoiceChangeValue.revision,
      period: z
        .strictObject({
          starts_on: InvoiceChangeValue.date,
          ends_on: InvoiceChangeValue.date,
        })
        .refine((value) => value.starts_on <= value.ends_on, "period ends before it starts"),
    }),
  ])

  /**
   * 請求書を送る相手の連絡先。取引先の主体（社外の人物か組織）の連絡先の識別子と版で指し、ユースケースが連絡先の公開操作で
   * 主体のものであることを保存の前に確かめる。交付した版で固定し、受け手の名称は取引先の名称の写しのまま
   * 持つ。
   */
  private static readonly contact = z.strictObject({
    id: z.uuid().lowercase(),
    revision: InvoiceChangeValue.revision,
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({
      type: z.literal("issued"),
      copy: z
        .strictObject({
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          byte_size: z.number().int().positive(),
        })
        .optional(),
      application_number: InvoiceChangeValue.applicationNumber,
    }),
    z.strictObject({
      type: z.literal("voided"),
      application_number: InvoiceChangeValue.applicationNumber,
    }),
    z.strictObject({ type: z.literal("discarded") }),
  ])

  private static readonly STATUS_OF = {
    drafted: "draft",
    revised: "draft",
    issued: "issued",
    voided: "voided",
    discarded: "discarded",
  } as const

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      kind: z.enum(["invoice", "return"]),
      number: InvoiceChangeValue.text.optional(),
      billing_plan: z
        .strictObject({
          id: z.uuid().lowercase(),
          revision: z.number().int().min(1).max(2147483646),
          line: z.number().int().positive(),
        })
        .optional(),
      original: z.strictObject({ invoice_id: z.uuid() }).nullable(),
      basis: InvoiceChangeValue.basis.nullable(),
      counterparty: InvoiceChangeValue.counterpartyRef,
      contact: InvoiceChangeValue.contact.nullable(),
      issued_on: InvoiceChangeValue.date,
      due_on: InvoiceChangeValue.date.nullable(),
      price_basis: z.enum(["exclusive", "inclusive"]),
      lines: z.array(InvoiceChangeValue.line).min(1),
      note: InvoiceChangeValue.note.nullable(),
      status: z.enum(["draft", "issued", "voided", "discarded"]),
      change: InvoiceChangeValue.change,
      reason: InvoiceChangeValue.note,
    })
    .refine((value) => InvoiceChangeValue.isConsistent(value), "inconsistent invoice")

  readonly id
  readonly expected_revision
  readonly kind
  readonly number
  readonly billing_plan
  readonly original
  readonly basis
  readonly counterparty
  readonly issued_on
  readonly due_on
  readonly price_basis
  readonly lines
  readonly note
  readonly status
  readonly change
  readonly reason
  readonly contact

  constructor(props: Props) {
    const fields = InvoiceChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.kind = fields.kind
    this.number = fields.number
    this.billing_plan = fields.billing_plan
    this.original = fields.original
    this.basis = fields.basis
    this.counterparty = fields.counterparty
    this.issued_on = fields.issued_on
    this.due_on = fields.due_on
    this.price_basis = fields.price_basis
    this.lines = fields.lines
    this.note = fields.note
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    this.contact = fields.contact
    Object.freeze(this)
  }

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `InvoiceEntity` が持つ。 */
  static isConsistent(this: void, invoice: Props) {
    const ordered = invoice.lines.flatMap((line) =>
      line.order_line === null ? [] : [line.order_line],
    )

    const byOrder = invoice.basis?.type === "order"

    const kind =
      invoice.kind === "invoice"
        ? invoice.due_on !== null && invoice.issued_on <= invoice.due_on
        : invoice.original !== null &&
          invoice.basis === null &&
          invoice.due_on === null &&
          invoice.lines.every((line) => line.tax.date_basis === "original_sale")

    return (
      kind &&
      invoice.lines.every((line) => line.order_start === undefined || line.order_line !== null) &&
      (!invoice.billing_plan || invoice.kind === "invoice") &&
      (byOrder ? ordered.length > 0 : ordered.length === 0) &&
      new Set(ordered).size === ordered.length &&
      InvoiceChangeValue.STATUS_OF[invoice.change.type] === invoice.status
    )
  }

  /** 下書きを足すか訂正する版か。発行者と税額を求めるのはこの版だけ。 */
  get isDraft() {
    return this.change.type === "drafted" || this.change.type === "revised"
  }

  /** 明細の金額の合計。税抜か税込かは `price_basis` で決まる。安全な整数を超えうるのでBigIntで返す。 */
  get linesTotal() {
    return this.lines.reduce((sum, line) => sum + BigInt(line.amount_minor), 0n)
  }

  /** 契約は円建て。価格を定めた契約では、値引き後の明細合計か、単価を照合する。 */
  matchesContract(
    pricing:
      | { method: "none" }
      | { method: "fixed" | "recurring"; currency: string; amount_minor: number }
      | { method: "unit"; currency: string; unit_minor: number },
  ) {
    if (pricing.method === "none") {
      return true
    }

    if (pricing.currency !== "JPY") {
      return false
    }

    return pricing.method === "unit"
      ? this.lines.every((line) => line.unit_minor === pricing.unit_minor)
      : this.linesTotal <= BigInt(pricing.amount_minor)
  }

  /** 定期契約の初日を基準に、請求の対象期間を含む一周期を求める。月末の補正は初日から毎回やり直す。 */
  billingCycle(anchor: string, interval: "monthly" | "quarterly" | "yearly") {
    if (this.basis?.type !== "contract" || this.basis.period.starts_on < anchor) {
      return null
    }

    const first = this.basis.period.starts_on

    const months =
      (Number(first.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12 +
      Number(first.slice(5, 7)) -
      Number(anchor.slice(5, 7))

    const duration = { monthly: 1, quarterly: 3, yearly: 12 }[interval]
    const floor = months - (months % duration)
    const start = addMonths(anchor, floor) > first ? floor - duration : floor
    const left = (9999 - Number(anchor.slice(0, 4))) * 12 + 12 - Number(anchor.slice(5, 7))
    const next = start + duration > left ? null : addMonths(anchor, start + duration)

    if (next && this.basis.period.ends_on >= next) {
      return null
    }

    return { from: addMonths(anchor, start), next }
  }

  /** 種類と元の請求書が前の版と同じか。下書きを訂正しても変えない。 */
  hasSameOrigin(other: InvoiceChangeValue) {
    return this.kind === other.kind && sameJson(this.original, other.original)
  }

  /** 前の版と内容が同じか。下書きと訂正の他の版は内容を変えない。 */
  hasSameContent(other: InvoiceChangeValue) {
    return sameJson(this.content, other.content)
  }

  private get content() {
    return omitKeys(this, ["expected_revision", "status", "change", "reason"])
  }
}
