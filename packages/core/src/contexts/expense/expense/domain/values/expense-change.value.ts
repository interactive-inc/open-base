import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  spent_on: string
  payee: {
    name: string
    registration_number: string | null
    counterparty: { id: string; revision: number; name: string } | null
  }
  purpose: string
  account_code: string | null
  lines: {
    category: string
    amount_minor: number
    stated_tax_minor: number | null
    transitional: Record<string, string> | null
    /** 費用を負担する案件と部門。 */
    project_id?: string | undefined
    organization_id?: string | undefined
  }[]
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
    form: "electronic" | "scan"
    received_on: string
  }[]
  corrects: { expense_id: string } | null
  note: string | null
  status: "draft" | "voided" | "discarded" | "approved" | "reimbursed"
  change:
    | { type: "drafted" }
    | { type: "revised" }
    | { type: "approved"; application_number: number }
    | {
        type: "reimbursed"
        reimbursed_on: string
        method: "bank_transfer" | "cash" | "other"
        reference: string | null
      }
    | { type: "voided"; application_number: number }
    | { type: "discarded" }
  reason: string
}>

/**
 * 経費の一つの版。立て替えた従業員が下書きを足して訂正し、本人以外の承認を受けた版を承認の版にするか、
 * 下書きを取り消す。承認した経費は、払い戻した事実を記録するか、承認を受けて取り消す。払い戻しの送金はしない。
 * `corrects` は、取り消した経費を直して申請し直すときに元の経費を指す。
 */
export class ExpenseChangeValue {
  /** 支払った日、証憑を受け取った日、払い戻した日。暦の日付で持ち、時刻を持たない。 */
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly text = z.string().trim().min(1).max(200)
  private static readonly note = z.string().trim().min(1).max(1000)
  private static readonly minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
  private static readonly positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
  /** Systemの申請と判断の番号。承認を受けた申請だけを承認と取消の版に使う。 */
  private static readonly applicationNumber = z.number().int().positive().max(2147483647)
  /** 勘定科目の番号。仕訳の勘定科目と同じ形で、使えるかは仕訳の側が確かめる。 */
  private static readonly accountCode = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
  /** 適格請求書発行事業者の登録番号。形だけを確かめ、実在と有効かは導入先が確かめる。 */
  private static readonly registrationNumber = z.string().regex(/^T\d{13}$/)
  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  /**
   * 領収書の税率ごとの記載の一行。金額は税込で、`stated_tax_minor` は領収書に書かれた消費税額（書かれて
   * いなければnull）。区分と経過措置の値は消費税の公開操作が検証し、
   * ここでは形だけを確かめる。税率は経費の支払った日で選ぶ。
   */
  private static readonly line = z
    .strictObject({
      category: ExpenseChangeValue.token,
      amount_minor: ExpenseChangeValue.positiveMinor,
      stated_tax_minor: ExpenseChangeValue.minor.nullable(),
      transitional: z.record(ExpenseChangeValue.token, z.string().min(1).max(40)).nullable(),
      project_id: z.uuid().lowercase().optional(),
      organization_id: z.uuid().lowercase().optional(),
    })
    .refine(
      (line) => line.stated_tax_minor === null || line.stated_tax_minor < line.amount_minor,
      "stated tax exceeds the amount",
    )

  /**
   * 証憑。Systemの添付の内容のハッシュ、名前、形式、大きさを固定し、版と同じバッチで紐付ける。
   * `form` は電子で受け取ったもの（電子取引データ）か、紙を読み取ったもの（スキャナ保存）か。
   * `received_on` は証憑を受け取った日で、入力（版に足した日）より後にはできない。
   */
  private static readonly evidenceItem = z.strictObject({
    attachment_id: z.uuid(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    form: z.enum(["electronic", "scan"]),
    received_on: ExpenseChangeValue.date,
  })

  /**
   * 支払先。領収書の名称と登録番号を写す。取引先の台帳にある相手は識別子、版、名称で指し、その版と
   * 消費税の登録情報を版の追記と同じバッチで確かめる。
   */
  private static readonly payee = z.strictObject({
    name: ExpenseChangeValue.text,
    registration_number: ExpenseChangeValue.registrationNumber.nullable(),
    counterparty: z
      .strictObject({
        id: z.uuid().lowercase(),
        revision: z.number().int().min(1).max(2147483647),
        name: ExpenseChangeValue.text,
      })
      .nullable(),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({
      type: z.literal("approved"),
      application_number: ExpenseChangeValue.applicationNumber,
    }),
    z.strictObject({
      type: z.literal("reimbursed"),
      reimbursed_on: ExpenseChangeValue.date,
      method: z.enum(["bank_transfer", "cash", "other"]),
      reference: ExpenseChangeValue.text.nullable(),
    }),
    z.strictObject({
      type: z.literal("voided"),
      application_number: ExpenseChangeValue.applicationNumber,
    }),
    z.strictObject({ type: z.literal("discarded") }),
  ])

  private static readonly STATUS_OF = {
    drafted: "draft",
    revised: "draft",
    approved: "approved",
    reimbursed: "reimbursed",
    voided: "voided",
    discarded: "discarded",
  } as const

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      spent_on: ExpenseChangeValue.date,
      payee: ExpenseChangeValue.payee,
      purpose: ExpenseChangeValue.text,
      account_code: ExpenseChangeValue.accountCode.nullable(),
      lines: z.array(ExpenseChangeValue.line).min(1).max(20),
      evidence: z.array(ExpenseChangeValue.evidenceItem).min(1).max(10),
      corrects: z.strictObject({ expense_id: z.uuid() }).nullable(),
      note: ExpenseChangeValue.note.nullable(),
      status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]),
      change: ExpenseChangeValue.change,
      reason: ExpenseChangeValue.note,
    })
    .refine((value) => ExpenseChangeValue.isConsistent(value), "inconsistent expense")

  readonly id
  readonly expected_revision
  readonly spent_on
  readonly payee
  readonly purpose
  readonly account_code
  readonly lines
  readonly evidence
  readonly corrects
  readonly note
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = ExpenseChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.spent_on = fields.spent_on
    this.payee = fields.payee
    this.purpose = fields.purpose
    this.account_code = fields.account_code
    this.lines = fields.lines
    this.evidence = fields.evidence
    this.corrects = fields.corrects
    this.note = fields.note
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `ExpenseEntity` が持つ。 */
  static isConsistent(this: void, expense: Props) {
    const ids = expense.evidence.map((item) => item.attachment_id)
    const hashes = expense.evidence.map((item) => item.sha256)

    const reimbursed =
      expense.change.type !== "reimbursed" || expense.change.reimbursed_on >= expense.spent_on

    return (
      ExpenseChangeValue.STATUS_OF[expense.change.type] === expense.status &&
      new Set(ids).size === ids.length &&
      new Set(hashes).size === hashes.length &&
      ExpenseChangeValue.totalOf(expense.lines) <= BigInt(Number.MAX_SAFE_INTEGER) &&
      expense.corrects?.expense_id !== expense.id &&
      reimbursed
    )
  }

  /** 下書きを足すか訂正する版か。税額と支払先を確かめるのはこの版だけ。 */
  get isDraft() {
    return this.change.type === "drafted" || this.change.type === "revised"
  }

  /** 経費の税込の額。明細の合計で、安全な整数に収まる。 */
  get totalMinor() {
    return Number(ExpenseChangeValue.totalOf(this.lines))
  }

  /** 明細が案件を指しているか。 */
  get hasProjects() {
    return this.lines.some((line) => line.project_id !== undefined)
  }

  /** 明細が部門を指しているか。 */
  get hasOrganizations() {
    return this.lines.some((line) => line.organization_id !== undefined)
  }

  /**
   * 領収書に書かれた税額が、税率ごとに一回だけ端数処理した税額と一致するか。書かれていない組は問わず、
   * 一部の明細だけに書かれた組は一致しないものとする。`lines` は明細の番号（0から）。
   */
  statesTaxOf(groups: readonly Readonly<{ lines: readonly number[]; tax_minor: number }>[]) {
    return groups.every((group) => {
      const stated = group.lines.map((index) => this.lines[index]?.stated_tax_minor ?? null)

      if (stated.every((value) => value === null)) {
        return true
      }

      return (
        stated.every((value) => value !== null) &&
        stated.reduce((sum, value) => sum + BigInt(value ?? 0), 0n) === BigInt(group.tax_minor)
      )
    })
  }

  /** 前の下書きの訂正として成り立つか。訂正の元の経費を変えず、証憑は外さずに後ろへ足す。 */
  revises(previous: ExpenseChangeValue) {
    return (
      sameJson(previous.corrects, this.corrects) &&
      sameJson(this.evidence.slice(0, previous.evidence.length), previous.evidence)
    )
  }

  /** 前の版と内容が同じか。下書きと訂正の他の版は内容を変えない。 */
  hasSameContent(other: ExpenseChangeValue) {
    return sameJson(this.content, other.content)
  }

  private get content() {
    return omitKeys(this, ["expected_revision", "status", "change", "reason"])
  }

  /** 金額をBigIntで足す。数のまま足すと、上限に近い明細が続いたときに丸められる。 */
  private static totalOf(lines: Props["lines"]) {
    return lines.reduce((sum, line) => sum + BigInt(line.amount_minor), 0n)
  }
}
