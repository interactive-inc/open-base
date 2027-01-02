import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  fiscal_transfer?:
    | { from: string; to: string; equity_code: string; last_posting_number: number }
    | undefined
  organization_id?: string | undefined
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
    /** この行の費用や収益が属する案件。 */
    project_id?: string | undefined
    /** 仕訳の部門と違う部門に付ける行の部門。 */
    organization_id?: string | undefined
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

/**
 * 仕訳の一つの版。下書きを足し、訂正し、承認を受けた版を計上するか、下書きを取り消す。
 * 計上した仕訳の訂正は `corrects` で元の仕訳を指す取消の仕訳（`reversal`）と、
 * 新しい仕訳（`replacement`）で行う。
 */
export class EntryChangeValue {
  static readonly MAX_LINES = 1000

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
  private static readonly text = z.string().trim().min(1).max(200)
  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  /**
   * 明細の消費税の区分と、税率を選ぶ取引の日付。区分と日付の根拠の値は消費税の公開操作が検証する。
   * ここでは形だけを確かめる。
   */
  private static readonly lineTax = z.strictObject({
    category: EntryChangeValue.token,
    taxed_on: EntryChangeValue.date,
    date_basis: EntryChangeValue.token,
    transitional: z.record(EntryChangeValue.token, z.string().min(1).max(40)).nullable(),
  })

  /**
   * 仕訳の一行。`role` が `tax` の行は、同じ側の課税の行に掛かる消費税（仮受・仮払）を記録する。
   * `tax` を持つ行が税額を計算する対象で、税抜か税込かは仕訳の `tax.price_basis` で決める。
   */
  private static readonly line = z
    .strictObject({
      side: z.enum(["debit", "credit"]),
      account_code: EntryChangeValue.code,
      sub_account_code: EntryChangeValue.code.nullable(),
      amount_minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      role: z.enum(["amount", "tax"]),
      tax: EntryChangeValue.lineTax.nullable(),
      memo: EntryChangeValue.text.nullable(),
      project_id: z.uuid().lowercase().optional(),
      organization_id: z.uuid().lowercase().optional(),
    })
    .refine((line) => line.role === "amount" || line.tax === null, "tax line cannot be taxed")

  /** 仕訳の元になった他のcontextの記録。同じ記録から下書きを二つ作らない。 */
  private static readonly source = z.strictObject({
    context: z.string().regex(/^[a-z][a-z_-]{0,39}$/),
    record_id: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[0-9A-Za-z_.:-]+$/),
    revision: z.number().int().min(1).max(2147483647),
  })

  /** 元帳と証憑を結ぶ添付。内容のハッシュと名前を固定し、Systemの添付と照合する。 */
  private static readonly evidence = z.strictObject({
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
      application_number: z.number().int().positive().max(2147483647),
    }),
    z.strictObject({ type: z.literal("discarded") }),
  ])

  private static readonly STATUS_OF = {
    drafted: "draft",
    revised: "draft",
    posted: "posted",
    discarded: "discarded",
  } as const

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      fiscal_transfer: z
        .strictObject({
          from: EntryChangeValue.date,
          to: EntryChangeValue.date,
          equity_code: EntryChangeValue.code,
          last_posting_number: z.number().int().nonnegative(),
        })
        .optional(),
      organization_id: z.uuid().lowercase().optional(),
      entry_date: EntryChangeValue.date,
      description: EntryChangeValue.text,
      counterparty: z
        .strictObject({
          id: z.uuid().lowercase(),
          revision: z.number().int().min(1).max(2147483647),
          name: EntryChangeValue.text,
        })
        .nullable(),
      lines: z.array(EntryChangeValue.line).min(2).max(EntryChangeValue.MAX_LINES),
      tax: z
        .strictObject({
          price_basis: z.enum(["exclusive", "inclusive"]),
          rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
        })
        .nullable(),
      source: EntryChangeValue.source.nullable(),
      corrects: z
        .strictObject({ entry_id: z.uuid(), kind: z.enum(["reversal", "replacement"]) })
        .nullable(),
      evidence: z.array(EntryChangeValue.evidence),
      status: z.enum(["draft", "posted", "discarded"]),
      change: EntryChangeValue.change,
      reason: z.string().trim().min(1).max(1000),
    })
    .refine((value) => EntryChangeValue.isBalanced(value), "journal_entry_unbalanced")
    .refine((value) => EntryChangeValue.isConsistent(value), "inconsistent journal entry")

  readonly id
  readonly expected_revision
  readonly fiscal_transfer
  readonly organization_id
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
    this.fiscal_transfer = fields.fiscal_transfer
    this.organization_id = fields.organization_id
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

  /**
   * ほかの業務の記録から起こす下書きを確かめて組み立てる。元の記録を必ず持ち、最初の版として下書きにする。
   * 取消の仕訳と新しい仕訳はここから作らない。
   */
  static draftFrom(input: unknown) {
    const parsed = EntryChangeValue.schema.safeParse(input)

    if (
      !parsed.success ||
      parsed.data.expected_revision !== 0 ||
      parsed.data.source === null ||
      parsed.data.corrects !== null ||
      parsed.data.change.type !== "drafted"
    ) {
      return new ConflictError("journal_draft_invalid")
    }

    return new EntryChangeValue(parsed.data)
  }

  /** 元の記録を取り消すとき、未計上の明細と証拠をそのまま残して下書きを破棄する。 */
  discardedDraft(revision: number) {
    return new EntryChangeValue({
      id: this.id,
      expected_revision: revision,
      fiscal_transfer: this.fiscal_transfer,
      organization_id: this.organization_id,
      entry_date: this.entry_date,
      description: this.description,
      counterparty: this.counterparty,
      lines: this.lines,
      tax: this.tax,
      source: this.source,
      corrects: this.corrects,
      evidence: this.evidence,
      status: "discarded",
      change: { type: "discarded" },
      reason: "元の計上の取消",
    })
  }

  /** 元の記録の取消に伴う逆仕訳。計上した時の明細から組み立て、再承認前には計上しない。`date` は逆仕訳の日付。 */
  reversalDraft(id: string, source: NonNullable<Props["source"]>, date: string) {
    return new EntryChangeValue({
      id,
      expected_revision: 0,
      fiscal_transfer: this.fiscal_transfer,
      organization_id: this.organization_id,
      entry_date: date,
      description: "元の記録の取消",
      counterparty: this.counterparty,
      lines: this.lines.map((item) => ({
        ...item,
        side: item.side === "debit" ? "credit" : "debit",
      })),
      tax: this.tax,
      source,
      corrects: { entry_id: this.id, kind: "reversal" },
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: "元の記録の取消から起こした下書き",
    })
  }

  /** 借方と貸方の合計が一致し、どちらも正で、合計が安全な整数に収まる。 */
  static isBalanced(this: void, entry: Pick<Props, "lines">) {
    const debit = EntryChangeValue.totalOf(entry.lines, "debit")

    return (
      debit > 0n &&
      debit === EntryChangeValue.totalOf(entry.lines, "credit") &&
      debit <= BigInt(Number.MAX_SAFE_INTEGER)
    )
  }

  /**
   * 行に部門を付けた仕訳は、部門ごとにも貸借が一致する。部門の試算表で貸借が食い違わない。行に部門が無ければ仕訳の
   * 部門を使う。
   */
  private static isBalancedByOrganization(entry: Pick<Props, "lines" | "organization_id">) {
    const net = new Map<string | undefined, bigint>()

    for (const line of entry.lines) {
      const organization = line.organization_id ?? entry.organization_id
      const amount = BigInt(line.amount_minor)

      net.set(
        organization,
        (net.get(organization) ?? 0n) + (line.side === "debit" ? amount : -amount),
      )
    }

    return [...net.values()].every((amount) => amount === 0n)
  }

  /** 仕訳と行が指す部門。重なりを除く。 */
  get organizationIds() {
    return [
      ...new Set(
        [this.organization_id, ...this.lines.map((line) => line.organization_id)].filter(
          (id) => id !== undefined,
        ),
      ),
    ]
  }

  /** 行が案件を指しているか。 */
  addsProjectTo(previous: EntryChangeValue | null) {
    const known = new Set(previous?.lines.map((line) => line.project_id))

    return this.lines.some((line) => line.project_id !== undefined && !known.has(line.project_id))
  }

  /** 一つの版の中で成り立つ、貸借の一致の他の規則。税の設定と明細が食い違わない。 */
  static isConsistent(this: void, entry: Props) {
    const ids = entry.evidence.map((item) => item.attachment_id)
    const taxed = entry.lines.some((line) => line.tax !== null || line.role === "tax")

    return (
      (!entry.fiscal_transfer ||
        (!entry.organization_id &&
          !entry.tax &&
          !entry.counterparty &&
          !entry.source &&
          entry.corrects?.kind !== "replacement" &&
          entry.lines.every((line) => !line.project_id && !line.organization_id) &&
          entry.fiscal_transfer.to === entry.entry_date)) &&
      EntryChangeValue.isBalancedByOrganization(entry) &&
      (entry.tax !== null || !taxed) &&
      (entry.tax?.price_basis !== "inclusive" ||
        entry.lines.every((line) => line.role !== "tax")) &&
      EntryChangeValue.STATUS_OF[entry.change.type] === entry.status &&
      new Set(ids).size === ids.length
    )
  }

  /** 下書きを足すか訂正する版か。税額と取引先を確かめるのはこの版だけ。 */
  get isDraft() {
    return this.change.type === "drafted" || this.change.type === "revised"
  }

  /** 仕訳の金額。借方の合計で、貸方の合計と等しい。 */
  get totalMinor() {
    return Number(EntryChangeValue.totalOf(this.lines, "debit"))
  }

  /** 借方か貸方の課税の行。`index` は仕訳の行の番号（0から）。 */
  taxedLines(side: "debit" | "credit") {
    return this.lines.flatMap((line, index) =>
      line.side === side && line.tax !== null
        ? [{ index, amount_minor: line.amount_minor, tax: line.tax }]
        : [],
    )
  }

  /** 借方か貸方に、消費税（仮受・仮払）を記録した行があるか。 */
  hasTaxLine(side: "debit" | "credit") {
    return this.lines.some((line) => line.side === side && line.role === "tax")
  }

  /** 借方か貸方の、消費税を記録した行の合計。 */
  recordedTax(side: "debit" | "credit") {
    return EntryChangeValue.totalOf(
      this.lines.filter((line) => line.role === "tax"),
      side,
    )
  }

  /** 元の仕訳の各行を同じ順に貸借だけ入れ替え、取引先と税の設定を変えていないか。 */
  mirrors(original: EntryChangeValue) {
    return (
      original.lines.length === this.lines.length &&
      original.lines.every((line, index) =>
        sameJson({ ...line, side: line.side === "debit" ? "credit" : "debit" }, this.lines[index]),
      ) &&
      sameJson(this.fiscal_transfer, original.fiscal_transfer) &&
      original.organization_id === this.organization_id &&
      original.counterparty?.id === this.counterparty?.id &&
      sameJson(original.tax, this.tax)
    )
  }

  /** 元の記録と訂正の対象が前の版と同じか。下書きを訂正しても変えない。 */
  hasSameOrigin(other: EntryChangeValue) {
    return sameJson(this.source, other.source) && sameJson(this.corrects, other.corrects)
  }

  /** 前の版と内容が同じか。計上と取消の版は内容を変えない。 */
  hasSameContent(other: EntryChangeValue) {
    return sameJson(this.content, other.content)
  }

  /** 前の版に足した証憑。前の版の証憑を外したら null。 */
  evidenceAddedTo(previous: EntryChangeValue | null) {
    const kept = previous?.evidence ?? []

    return sameJson(this.evidence.slice(0, kept.length), kept)
      ? this.evidence.slice(kept.length)
      : null
  }

  private get content() {
    return omitKeys(this, ["expected_revision", "status", "change", "reason"])
  }

  /** 金額をBigIntで足す。数のまま足すと、上限に近い行が続いたときに丸められる。 */
  private static totalOf(lines: Props["lines"], side: "debit" | "credit") {
    return lines
      .filter((line) => line.side === side)
      .reduce((sum, line) => sum + BigInt(line.amount_minor), 0n)
  }
}
