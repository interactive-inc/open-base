import { z } from "zod"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"

export type InvoiceLine = z.infer<typeof InvoiceChangeValue.lineSchema>
type InvoiceFields = z.infer<typeof InvoiceChangeValue.fieldsSchema>
type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "invoice" | "return"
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
  }[]
  note: string | null
  status: "draft" | "voided" | "issued" | "discarded"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "issued"; application_number: number }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
  contact?: { id: string; revision: number } | null | undefined
}>

export class InvoiceChangeValue {
  readonly id
  readonly expected_revision
  readonly kind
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

  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  /**
   * 明細の消費税の区分と、税率を選ぶ取引の日付。区分と日付の根拠の値は消費税の公開操作が検証する。
   * 業務context同士は依存しないため、ここでは形だけを確かめる。
   */
  private static readonly lineTax = z.strictObject({
    category: InvoiceChangeValue.token,
    taxed_on: invoiceFieldRules.dateSchema,
    date_basis: InvoiceChangeValue.token,
    transitional: z.record(InvoiceChangeValue.token, z.string().min(1).max(40)).nullable(),
  })

  /**
   * 請求書の一行。取引の内容、数量、単価、値引きと、その差の金額を持つ。金額は税抜か税込かを請求書の
   * `price_basis` で決める。`order_line` は受注の明細の番号（1から）で、受注から作る請求書だけが持つ。
   */
  static readonly lineSchema = z
    .strictObject({
      description: invoiceFieldRules.textSchema,
      quantity: z.number().int().positive().max(1000000),
      unit_minor: invoiceFieldRules.minorSchema,
      discount_minor: invoiceFieldRules.minorSchema,
      amount_minor: invoiceFieldRules.minorSchema,
      tax: InvoiceChangeValue.lineTax,
      order_line: z.number().int().min(1).max(50).nullable(),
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
      contract_revision: invoiceFieldRules.revisionSchema,
      period: z
        .strictObject({
          starts_on: invoiceFieldRules.dateSchema,
          ends_on: invoiceFieldRules.dateSchema,
        })
        .refine((value) => value.starts_on <= value.ends_on, "period ends before it starts"),
    }),
  ])

  /**
   * 請求書を送る相手の連絡先。取引先の主体（社外の人物か組織）の連絡先の識別子と版で指し、合成側が連絡先の公開操作で
   * 主体のものであることを版の追記と同じバッチで確かめる。交付した版で固定し、受け手の名称は取引先の名称の写しのまま
   * 持つ。
   */
  private static readonly contact = z.strictObject({
    id: z.uuid().lowercase(),
    revision: invoiceFieldRules.revisionSchema,
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({
      type: z.literal("issued"),
      application_number: invoiceFieldRules.applicationNumberSchema,
    }),
    z.strictObject({
      type: z.literal("voided"),
      application_number: invoiceFieldRules.applicationNumberSchema,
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

  /**
   * 請求書の一つの版。`kind` が `invoice` なら適格請求書、`return` なら返品や値引きの返還の請求書。
   * `original` は、返還の請求書では交付した元の請求書を、請求書では取り消した請求書を修正して交付し直す
   * ときの元の請求書を指す。下書きを足し、訂正し、承認を受けた版を交付するか、下書きを取り消す。
   * 交付した請求書は承認を受けて取り消す。`contact` は送る相手の連絡先の版で、交付した版から変えない。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: invoiceFieldRules.expectedRevisionSchema,
    kind: z.enum(["invoice", "return"]),
    original: z.strictObject({ invoice_id: z.uuid() }).nullable(),
    basis: InvoiceChangeValue.basis.nullable(),
    counterparty: invoiceFieldRules.counterpartySchema,
    /** 以前の版は持たないため、省いたときは連絡先を指さない。 */
    contact: InvoiceChangeValue.contact.nullable().default(null),
    issued_on: invoiceFieldRules.dateSchema,
    due_on: invoiceFieldRules.dateSchema.nullable(),
    price_basis: z.enum(["exclusive", "inclusive"]),
    lines: z.array(InvoiceChangeValue.lineSchema).min(1).max(1000),
    note: invoiceFieldRules.noteSchema.nullable(),
    status: z.enum(["draft", "issued", "voided", "discarded"]),
    change: InvoiceChangeValue.change,
    reason: invoiceFieldRules.noteSchema,
  })

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `InvoiceEntity` が持つ。 */
  static isConsistent(this: void, invoice: InvoiceFields) {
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
      (byOrder ? ordered.length > 0 : ordered.length === 0) &&
      new Set(ordered).size === ordered.length &&
      InvoiceChangeValue.STATUS_OF[invoice.change.type] === invoice.status
    )
  }

  static readonly schema = InvoiceChangeValue.fieldsSchema.refine(
    InvoiceChangeValue.isConsistent,
    "inconsistent invoice",
  )
}
