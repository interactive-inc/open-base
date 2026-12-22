import { z } from "zod"
import { expenseFieldRules } from "@open-base/core/accounting/expense/lib/expense-field-rules"
import { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"

const change = z.discriminatedUnion("type", [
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

export const expenseInputSchema = z
  .strictObject({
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
    change,
    reason: expenseFieldRules.noteSchema,
  })
  .refine(ExpenseChangeValue.isConsistent, "inconsistent expense")
