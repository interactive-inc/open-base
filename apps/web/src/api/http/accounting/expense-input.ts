import { z } from "zod"
import { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)
const positiveMinor = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const revision = z.number().int().min(1).max(2147483647)
const expectedRevision = z.number().int().min(0).max(2147483646)
const applicationNumber = z.number().int().positive().max(2147483647)
const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/** 領収書の一行。税額は領収書に書かれていれば写し、書かれていなければ null にする。 */
const line = z
  .strictObject({
    category: token,
    amount_minor: positiveMinor,
    stated_tax_minor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
    transitional: z.record(token, z.string().min(1).max(40)).nullable(),
    /** 費用を負担する案件と部門。 */
    project_id: z.uuid().lowercase().optional(),
    organization_id: z.uuid().lowercase().optional(),
  })
  .refine(
    (value) => value.stated_tax_minor === null || value.stated_tax_minor < value.amount_minor,
    "stated tax exceeds the amount",
  )

const evidence = z.strictObject({
  attachment_id: z.uuid().lowercase(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  form: z.enum(["electronic", "scan"]),
  received_on: date,
})

const payee = z.strictObject({
  name: text,
  registration_number: z
    .string()
    .regex(/^T\d{13}$/)
    .nullable(),
  counterparty: z.strictObject({ id: z.uuid().lowercase(), revision, name: text }).nullable(),
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("approved"),
    application_number: applicationNumber,
  }),
  z.strictObject({
    type: z.literal("reimbursed"),
    reimbursed_on: date,
    method: z.enum(["bank_transfer", "cash", "other"]),
    reference: text.nullable(),
  }),
  z.strictObject({
    type: z.literal("voided"),
    application_number: applicationNumber,
  }),
  z.strictObject({ type: z.literal("discarded") }),
])

export const expenseInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: expectedRevision,
    spent_on: date,
    payee,
    purpose: text,
    account_code: z
      .string()
      .regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
      .nullable(),
    lines: z.array(line).min(1).max(20),
    evidence: z.array(evidence).min(1).max(10),
    corrects: z.strictObject({ expense_id: z.uuid().lowercase() }).nullable(),
    note: note.nullable(),
    status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]),
    change,
    reason: note,
  })
  .refine(ExpenseChangeValue.isConsistent, "inconsistent expense")
