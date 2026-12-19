import { z } from "zod"
import {
  expenseAccountCodeSchema,
  expenseApplicationNumberSchema,
  expenseDateSchema,
  expenseExpectedRevisionSchema,
  expenseMinorSchema,
  expenseNoteSchema,
  expensePositiveMinorSchema,
  expenseRegistrationNumberSchema,
  expenseRevisionSchema,
  expenseTextSchema,
  isSafeMinor,
  sumMinor,
} from "@open-base/core/accounting/expense/domain/schemas/expense-field.schema"

const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/**
 * 領収書の税率ごとの記載の一行。金額は税込で、`stated_tax_minor` は領収書に書かれた消費税額（書かれて
 * いなければnull）。区分と経過措置の値は消費税の公開操作が検証する。業務context同士は依存しないため、
 * ここでは形だけを確かめる。税率は経費の支払った日で選ぶ。
 */
export const expenseLineSchema = z
  .strictObject({
    category: token,
    amount_minor: expensePositiveMinorSchema,
    stated_tax_minor: expenseMinorSchema.nullable(),
    transitional: z.record(token, z.string().min(1).max(40)).nullable(),
  })
  .refine(
    (line) => line.stated_tax_minor === null || line.stated_tax_minor < line.amount_minor,
    "stated tax exceeds the amount",
  )
export type ExpenseLine = z.infer<typeof expenseLineSchema>

/**
 * 証憑。Systemの添付の内容のハッシュ、名前、形式、大きさを固定し、版と同じバッチで紐付ける。
 * `form` は電子で受け取ったもの（電子取引データ）か、紙を読み取ったもの（スキャナ保存）か。
 * `received_on` は証憑を受け取った日で、入力（版に足した日）より後にはできない。
 */
export const expenseEvidenceSchema = z.strictObject({
  attachment_id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  form: z.enum(["electronic", "scan"]),
  received_on: expenseDateSchema,
})
export type ExpenseEvidence = z.infer<typeof expenseEvidenceSchema>

/**
 * 支払先。領収書の名称と登録番号を写す。取引先の台帳にある相手は識別子、版、名称で指し、その版と
 * 消費税の登録情報を版の追記と同じバッチで確かめる。
 */
export const expensePayeeSchema = z.strictObject({
  name: expenseTextSchema,
  registration_number: expenseRegistrationNumberSchema.nullable(),
  counterparty: z
    .strictObject({ id: z.uuid(), revision: expenseRevisionSchema, name: expenseTextSchema })
    .nullable(),
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("approved"),
    application_number: expenseApplicationNumberSchema,
  }),
  z.strictObject({
    type: z.literal("reimbursed"),
    reimbursed_on: expenseDateSchema,
    method: z.enum(["bank_transfer", "cash", "other"]),
    reference: expenseTextSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("voided"), application_number: expenseApplicationNumberSchema }),
  z.strictObject({ type: z.literal("discarded") }),
])

const STATUS_OF = {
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
export const expenseFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: expenseExpectedRevisionSchema,
  spent_on: expenseDateSchema,
  payee: expensePayeeSchema,
  purpose: expenseTextSchema,
  account_code: expenseAccountCodeSchema.nullable(),
  lines: z.array(expenseLineSchema).min(1).max(20),
  evidence: z.array(expenseEvidenceSchema).min(1).max(10),
  corrects: z.strictObject({ expense_id: z.uuid() }).nullable(),
  note: expenseNoteSchema.nullable(),
  status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]),
  change,
  reason: expenseNoteSchema,
})
type ExpenseFields = z.infer<typeof expenseFieldsSchema>

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `ExpenseEntity` が持つ。 */
export function isConsistentExpense(expense: ExpenseFields) {
  const ids = expense.evidence.map((item) => item.attachment_id)
  const hashes = expense.evidence.map((item) => item.sha256)
  const reimbursed =
    expense.change.type !== "reimbursed" || expense.change.reimbursed_on >= expense.spent_on
  return (
    STATUS_OF[expense.change.type] === expense.status &&
    new Set(ids).size === ids.length &&
    new Set(hashes).size === hashes.length &&
    isSafeMinor(sumMinor(expense.lines.map((line) => line.amount_minor))) &&
    expense.corrects?.expense_id !== expense.id &&
    reimbursed
  )
}

export const expenseCommandSchema = expenseFieldsSchema.refine(
  isConsistentExpense,
  "inconsistent expense",
)
export type ExpenseCommand = z.infer<typeof expenseCommandSchema>
