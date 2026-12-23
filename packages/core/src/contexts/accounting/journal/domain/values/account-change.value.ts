import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"

type JournalAccountCategory = (typeof categories)[number]
type JournalSide = "debit" | "credit"
type Props = Readonly<{
  id: string
  expected_revision: number
  code: string
  name: string
  category: "asset" | "liability" | "equity" | "revenue" | "expense"
  valid_from: string
  valid_until: string | null
  sub_accounts: { code: string; name: string; valid_from: string; valid_until: string | null }[]
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "voided" }
  reason: string
}>

const categories = ["asset", "liability", "equity", "revenue", "expense"] as const

const subAccount = z
  .strictObject({
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
  })
  .refine(journalFieldRules.isValidPeriod, "sub account expires before it starts")

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("voided") }),
])

/**
 * 勘定科目の一つの版。科目の番号と区分は導入先が決め、最初の版から変えない。
 * `valid_from` から `valid_until` の前日まで仕訳に使える。補助科目も同じく期間を持つ。
 */
const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    category: z.enum(categories),
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
    sub_accounts: z.array(subAccount).max(500),
    status: z.enum(["active", "voided"]),
    change: change,
    reason: journalFieldRules.noteSchema,
  })
  .refine((value) => AccountChangeValue.isConsistent(value), "inconsistent journal account")

export class AccountChangeValue {
  /** 勘定科目の区分。資産、負債、純資産、収益、費用。 */
  static readonly JOURNAL_ACCOUNT_CATEGORIES = categories

  readonly id
  readonly expected_revision
  readonly code
  readonly name
  readonly category
  readonly valid_from
  readonly valid_until
  readonly sub_accounts
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.code = fields.code
    this.name = fields.name
    this.category = fields.category
    this.valid_from = fields.valid_from
    this.valid_until = fields.valid_until
    this.sub_accounts = fields.sub_accounts
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  /** 残高を持つ側。資産と費用は借方、負債、純資産、収益は貸方。 */
  static normalSideOf(category: JournalAccountCategory): JournalSide {
    return category === "asset" || category === "expense" ? "debit" : "credit"
  }

  static isConsistent(this: void, account: Props) {
    const codes = account.sub_accounts.map((sub) => sub.code)

    return (
      journalFieldRules.isValidPeriod(account) &&
      new Set(codes).size === codes.length &&
      (account.change.type === "voided") === (account.status === "voided")
    )
  }
}
