import { z } from "zod"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const text = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/**
 * 仕訳の一行。`role` が `tax` の行は、同じ側の課税の行に掛かる消費税（仮受・仮払）を記録する。
 * `tax` を持つ行が税額を計算する対象で、区分と日付の根拠の値は消費税の公開操作が検証する。
 */
const line = z
  .strictObject({
    side: z.enum(["debit", "credit"]),
    account_code: code,
    sub_account_code: code.nullable(),
    amount_minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    role: z.enum(["amount", "tax"]),
    tax: z
      .strictObject({
        category: token,
        taxed_on: date,
        date_basis: token,
        transitional: z.record(token, z.string().min(1).max(40)).nullable(),
      })
      .nullable(),
    memo: text.nullable(),
    /** この行の費用や収益が属する案件。 */
    project_id: z.uuid().lowercase().optional(),
    /** 行ごとの部門。使うときは部門ごとに貸借を一致させる。 */
    organization_id: z.uuid().lowercase().optional(),
  })
  .refine((value) => value.role === "amount" || value.tax === null, "tax line cannot be taxed")

const source = z.strictObject({
  context: z.string().regex(/^[a-z][a-z_-]{0,39}$/),
  record_id: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[0-9A-Za-z_.:-]+$/),
  revision: z.number().int().min(1).max(2147483647),
})

const evidence = z.strictObject({
  attachment_id: z.uuid().lowercase(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({
    type: z.literal("posted"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("discarded") }),
])

export const journalEntryInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    fiscal_transfer: z
      .strictObject({
        from: date,
        to: date,
        equity_code: code,
        last_posting_number: z.number().int().nonnegative(),
      })
      .optional(),
    organization_id: z.uuid().lowercase().optional(),
    entry_date: date,
    description: text,
    counterparty: z
      .strictObject({
        id: z.uuid().lowercase(),
        revision: z.number().int().min(1).max(2147483647),
        name: text,
      })
      .nullable(),
    lines: z.array(line).min(2).max(EntryChangeValue.MAX_LINES),
    tax: z
      .strictObject({
        price_basis: z.enum(["exclusive", "inclusive"]),
        rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
      })
      .nullable(),
    source: source.nullable(),
    corrects: z
      .strictObject({ entry_id: z.uuid().lowercase(), kind: z.enum(["reversal", "replacement"]) })
      .nullable(),
    evidence: z.array(evidence),
    status: z.enum(["draft", "posted", "discarded"]),
    change,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(EntryChangeValue.isBalanced, "journal_entry_unbalanced")
  .refine(EntryChangeValue.isConsistent, "inconsistent journal entry")
