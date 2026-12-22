import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"

export type JournalLine = z.infer<typeof EntryChangeValue.lineSchema>
export type JournalEvidence = z.infer<typeof EntryChangeValue.evidenceSchema>
type JournalEntryFields = z.infer<typeof EntryChangeValue.fieldsSchema>
type Props = Readonly<{
  id: string
  expected_revision: number
  entry_date: string
  description: string
  counterparty: { id: string; revision: number; name: string } | null
  lines: {
    side: "debit" | "credit"
    account_code: string
    sub_account_code: string | null
    amount_minor: number
    role: "tax" | "amount"
    tax: {
      category: string
      taxed_on: string
      date_basis: string
      transitional: Record<string, string> | null
    } | null
    memo: string | null
  }[]
  tax: {
    price_basis: "inclusive" | "exclusive"
    rounding: "floor" | "ceil" | "half_up" | null
  } | null
  source: { context: string; record_id: string; revision: number } | null
  corrects: { entry_id: string; kind: "reversal" | "replacement" } | null
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "draft" | "discarded" | "posted"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "posted"; application_number: number }
    | { type: "discarded" }
  reason: string
}>

export class EntryChangeValue {
  readonly id
  readonly expected_revision
  readonly entry_date
  readonly description
  readonly counterparty
  readonly lines
  readonly tax
  readonly source
  readonly corrects
  readonly evidence
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = EntryChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.entry_date = fields.entry_date
    this.description = fields.description
    this.counterparty = fields.counterparty
    this.lines = fields.lines
    this.tax = fields.tax
    this.source = fields.source
    this.corrects = fields.corrects
    this.evidence = fields.evidence
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  /**
   * 明細の消費税の区分と、税率を選ぶ取引の日付。区分と日付の根拠の値は消費税の公開操作が検証する。
   * 業務context同士は依存しないため、ここでは形だけを確かめる。
   */
  private static readonly lineTax = z.strictObject({
    category: EntryChangeValue.token,
    taxed_on: journalFieldRules.dateSchema,
    date_basis: EntryChangeValue.token,
    transitional: z.record(EntryChangeValue.token, z.string().min(1).max(40)).nullable(),
  })

  /**
   * 仕訳の一行。`role` が `tax` の行は、同じ側の課税の行に掛かる消費税（仮受・仮払）を記録する。
   * `tax` を持つ行が税額を計算する対象で、税抜か税込かは仕訳の `tax.price_basis` で決める。
   */
  static readonly lineSchema = z
    .strictObject({
      side: z.enum(["debit", "credit"]),
      account_code: journalFieldRules.codeSchema,
      sub_account_code: journalFieldRules.codeSchema.nullable(),
      amount_minor: journalFieldRules.minorSchema,
      role: z.enum(["amount", "tax"]),
      tax: EntryChangeValue.lineTax.nullable(),
      memo: journalFieldRules.textSchema.nullable(),
    })
    .refine((line) => line.role === "amount" || line.tax === null, "tax line cannot be taxed")

  /** 仕訳の元になった他のcontextの記録。同じ記録から下書きを二つ作らない。 */
  static readonly sourceSchema = z.strictObject({
    context: z.string().regex(/^[a-z][a-z_-]{0,39}$/),
    record_id: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[0-9A-Za-z_.:-]+$/),
    revision: z.number().int().min(1).max(2147483647),
  })

  /** 元帳と証憑を結ぶ添付。内容のハッシュと名前を固定し、Systemの添付と照合する。 */
  static readonly evidenceSchema = z.strictObject({
    attachment_id: z.uuid(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({
      type: z.literal("posted"),
      application_number: journalFieldRules.applicationNumberSchema,
    }),
    z.strictObject({ type: z.literal("discarded") }),
  ])

  private static readonly STATUS_OF = {
    drafted: "draft",
    revised: "draft",
    posted: "posted",
    discarded: "discarded",
  } as const

  /**
   * 仕訳の一つの版。下書きを足し、訂正し、承認を受けた版を計上するか、下書きを取り消す。
   * 計上した仕訳の訂正は `corrects` で元の仕訳を指す取消の仕訳（`reversal`）と、
   * 新しい仕訳（`replacement`）で行う。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    entry_date: journalFieldRules.dateSchema,
    description: journalFieldRules.textSchema,
    counterparty: z
      .strictObject({
        id: z.uuid(),
        revision: z.number().int().min(1).max(2147483647),
        name: journalFieldRules.textSchema,
      })
      .nullable(),
    lines: z.array(EntryChangeValue.lineSchema).min(2).max(1000),
    tax: z
      .strictObject({
        price_basis: z.enum(["exclusive", "inclusive"]),
        rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
      })
      .nullable(),
    source: EntryChangeValue.sourceSchema.nullable(),
    corrects: z
      .strictObject({ entry_id: z.uuid(), kind: z.enum(["reversal", "replacement"]) })
      .nullable(),
    evidence: z.array(EntryChangeValue.evidenceSchema).max(50),
    status: z.enum(["draft", "posted", "discarded"]),
    change: EntryChangeValue.change,
    reason: journalFieldRules.noteSchema,
  })

  /** 借方と貸方の合計。 */
  static sides(lines: readonly JournalLine[]) {
    const of = (side: JournalLine["side"]) =>
      journalFieldRules.sumMinor(
        lines.filter((line) => line.side === side).map((line) => line.amount_minor),
      )

    return { debit: of("debit"), credit: of("credit") }
  }

  /** 借方と貸方の合計が一致し、どちらも正で、合計が安全な整数に収まる。 */
  static isBalanced(this: void, entry: Pick<JournalEntryFields, "lines">) {
    const source = EntryChangeValue.sides(entry.lines)
    const debit = source.debit
    const credit = source.credit

    return debit > 0n && debit === credit && debit <= BigInt(Number.MAX_SAFE_INTEGER)
  }

  /** 一つの版の中で成り立つ、貸借の一致の他の規則。税の設定と明細が食い違わない。 */
  static isConsistent(this: void, entry: JournalEntryFields) {
    const ids = entry.evidence.map((item) => item.attachment_id)
    const taxed = entry.lines.some((line) => line.tax !== null || line.role === "tax")

    return (
      (entry.tax !== null || !taxed) &&
      (entry.tax?.price_basis !== "inclusive" ||
        entry.lines.every((line) => line.role !== "tax")) &&
      EntryChangeValue.STATUS_OF[entry.change.type] === entry.status &&
      new Set(ids).size === ids.length
    )
  }

  static readonly schema = EntryChangeValue.fieldsSchema
    .refine(EntryChangeValue.isBalanced, "journal_entry_unbalanced")
    .refine(EntryChangeValue.isConsistent, "inconsistent journal entry")
}
