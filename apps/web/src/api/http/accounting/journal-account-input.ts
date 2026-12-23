import { z } from "zod"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const text = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const subAccount = z
  .strictObject({
    code: code,
    name: text,
    valid_from: date,
    valid_until: date.nullable(),
  })
  .refine(
    (value) => value.valid_until === null || value.valid_from < value.valid_until,
    "sub account expires before it starts",
  )

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("voided") }),
])

export const journalAccountInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    code: code,
    name: text,
    category: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
    valid_from: date,
    valid_until: date.nullable(),
    sub_accounts: z.array(subAccount).max(500),
    status: z.enum(["active", "voided"]),
    change,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(AccountChangeValue.isConsistent, "inconsistent journal account")
