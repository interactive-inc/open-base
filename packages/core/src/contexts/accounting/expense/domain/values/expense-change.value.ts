import { z } from "zod"
import { expenseFieldRules } from "@open-base/core/accounting/expense/lib/expense-field-rules"

export type ExpenseLine = z.infer<typeof ExpenseChangeValue.lineSchema>
export type ExpenseEvidence = z.infer<typeof ExpenseChangeValue.evidenceSchema>
type ExpenseFields = z.infer<typeof ExpenseChangeValue.fieldsSchema>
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

export class ExpenseChangeValue {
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

  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

  /**
   * 領収書の税率ごとの記載の一行。金額は税込で、`stated_tax_minor` は領収書に書かれた消費税額（書かれて
   * いなければnull）。区分と経過措置の値は消費税の公開操作が検証する。業務context同士は依存しないため、
   * ここでは形だけを確かめる。税率は経費の支払った日で選ぶ。
   */
  static readonly lineSchema = z
    .strictObject({
      category: ExpenseChangeValue.token,
      amount_minor: expenseFieldRules.positiveMinorSchema,
      stated_tax_minor: expenseFieldRules.minorSchema.nullable(),
      transitional: z.record(ExpenseChangeValue.token, z.string().min(1).max(40)).nullable(),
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
  static readonly evidenceSchema = z.strictObject({
    attachment_id: z.uuid(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    form: z.enum(["electronic", "scan"]),
    received_on: expenseFieldRules.dateSchema,
  })

  /**
   * 支払先。領収書の名称と登録番号を写す。取引先の台帳にある相手は識別子、版、名称で指し、その版と
   * 消費税の登録情報を版の追記と同じバッチで確かめる。
   */
  static readonly payeeSchema = z.strictObject({
    name: expenseFieldRules.textSchema,
    registration_number: expenseFieldRules.registrationNumberSchema.nullable(),
    counterparty: z
      .strictObject({
        id: z.uuid(),
        revision: expenseFieldRules.revisionSchema,
        name: expenseFieldRules.textSchema,
      })
      .nullable(),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({
      type: z.literal("approved"),
      application_number: expenseFieldRules.applicationNumberSchema,
    }),
    z.strictObject({
      type: z.literal("reimbursed"),
      reimbursed_on: expenseFieldRules.dateSchema,
      method: z.enum(["bank_transfer", "cash", "other"]),
      reference: expenseFieldRules.textSchema.nullable(),
    }),
    z.strictObject({
      type: z.literal("voided"),
      application_number: expenseFieldRules.applicationNumberSchema,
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

  /**
   * 経費の一つの版。立て替えた従業員が下書きを足して訂正し、本人以外の承認を受けた版を承認の版にするか、
   * 下書きを取り消す。承認した経費は、払い戻した事実を記録するか、承認を受けて取り消す。払い戻しの送金はしない。
   * `corrects` は、取り消した経費を直して申請し直すときに元の経費を指す。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: expenseFieldRules.expectedRevisionSchema,
    spent_on: expenseFieldRules.dateSchema,
    payee: ExpenseChangeValue.payeeSchema,
    purpose: expenseFieldRules.textSchema,
    account_code: expenseFieldRules.accountCodeSchema.nullable(),
    lines: z.array(ExpenseChangeValue.lineSchema).min(1).max(20),
    evidence: z.array(ExpenseChangeValue.evidenceSchema).min(1).max(10),
    corrects: z.strictObject({ expense_id: z.uuid() }).nullable(),
    note: expenseFieldRules.noteSchema.nullable(),
    status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]),
    change: ExpenseChangeValue.change,
    reason: expenseFieldRules.noteSchema,
  })

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `ExpenseEntity` が持つ。 */
  static isConsistent(this: void, expense: ExpenseFields) {
    const ids = expense.evidence.map((item) => item.attachment_id)
    const hashes = expense.evidence.map((item) => item.sha256)

    const reimbursed =
      expense.change.type !== "reimbursed" || expense.change.reimbursed_on >= expense.spent_on

    return (
      ExpenseChangeValue.STATUS_OF[expense.change.type] === expense.status &&
      new Set(ids).size === ids.length &&
      new Set(hashes).size === hashes.length &&
      expenseFieldRules.isSafeMinor(
        expenseFieldRules.sumMinor(expense.lines.map((line) => line.amount_minor)),
      ) &&
      expense.corrects?.expense_id !== expense.id &&
      reimbursed
    )
  }

  static readonly schema = ExpenseChangeValue.fieldsSchema.refine(
    ExpenseChangeValue.isConsistent,
    "inconsistent expense",
  )
}
