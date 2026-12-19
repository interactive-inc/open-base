import { z } from "zod"
import {
  isValidPeriod,
  journalCodeSchema,
  journalDateSchema,
  journalExpectedRevisionSchema,
  journalNoteSchema,
  journalTextSchema,
} from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"

/** 勘定科目の区分。資産、負債、純資産、収益、費用。 */
export const JOURNAL_ACCOUNT_CATEGORIES = [
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
] as const
export type JournalAccountCategory = (typeof JOURNAL_ACCOUNT_CATEGORIES)[number]
export type JournalSide = "debit" | "credit"

/** 残高を持つ側。資産と費用は借方、負債、純資産、収益は貸方。 */
export function normalSideOf(category: JournalAccountCategory): JournalSide {
  return category === "asset" || category === "expense" ? "debit" : "credit"
}

const subAccount = z
  .strictObject({
    code: journalCodeSchema,
    name: journalTextSchema,
    valid_from: journalDateSchema,
    valid_until: journalDateSchema.nullable(),
  })
  .refine(isValidPeriod, "sub account expires before it starts")

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("voided") }),
])

/**
 * 勘定科目の一つの版。科目の番号と区分は導入先が決め、最初の版から変えない。
 * `valid_from` から `valid_until` の前日まで仕訳に使える。補助科目も同じく期間を持つ。
 */
export const journalAccountFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: journalExpectedRevisionSchema,
  code: journalCodeSchema,
  name: journalTextSchema,
  category: z.enum(JOURNAL_ACCOUNT_CATEGORIES),
  valid_from: journalDateSchema,
  valid_until: journalDateSchema.nullable(),
  sub_accounts: z.array(subAccount).max(500),
  status: z.enum(["active", "voided"]),
  change,
  reason: journalNoteSchema,
})
type JournalAccountFields = z.infer<typeof journalAccountFieldsSchema>

export function isConsistentJournalAccount(account: JournalAccountFields) {
  const codes = account.sub_accounts.map((sub) => sub.code)
  return (
    isValidPeriod(account) &&
    new Set(codes).size === codes.length &&
    (account.change.type === "voided") === (account.status === "voided")
  )
}

export const journalAccountCommandSchema = journalAccountFieldsSchema.refine(
  isConsistentJournalAccount,
  "inconsistent journal account",
)
export type JournalAccountCommand = z.infer<typeof journalAccountCommandSchema>
