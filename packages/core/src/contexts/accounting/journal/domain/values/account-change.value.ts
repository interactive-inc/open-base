import { z } from "zod"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"

export type JournalAccountCategory = (typeof AccountChangeValue.JOURNAL_ACCOUNT_CATEGORIES)[number]
export type JournalSide = "debit" | "credit"
type JournalAccountFields = z.infer<typeof AccountChangeValue.fieldsSchema>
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

export class AccountChangeValue {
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
    const fields = AccountChangeValue.schema.parse(props)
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

  /** 勘定科目の区分。資産、負債、純資産、収益、費用。 */
  static readonly JOURNAL_ACCOUNT_CATEGORIES = [
    "asset",
    "liability",
    "equity",
    "revenue",
    "expense",
  ] as const

  /** 残高を持つ側。資産と費用は借方、負債、純資産、収益は貸方。 */
  static normalSideOf(category: JournalAccountCategory): JournalSide {
    return category === "asset" || category === "expense" ? "debit" : "credit"
  }

  private static readonly subAccount = z
    .strictObject({
      code: journalFieldRules.codeSchema,
      name: journalFieldRules.textSchema,
      valid_from: journalFieldRules.dateSchema,
      valid_until: journalFieldRules.dateSchema.nullable(),
    })
    .refine(journalFieldRules.isValidPeriod, "sub account expires before it starts")

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("registered") }),
    z.strictObject({ type: z.literal("updated") }),
    z.strictObject({ type: z.literal("voided") }),
  ])

  /**
   * 勘定科目の一つの版。科目の番号と区分は導入先が決め、最初の版から変えない。
   * `valid_from` から `valid_until` の前日まで仕訳に使える。補助科目も同じく期間を持つ。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    category: z.enum(AccountChangeValue.JOURNAL_ACCOUNT_CATEGORIES),
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
    sub_accounts: z.array(AccountChangeValue.subAccount).max(500),
    status: z.enum(["active", "voided"]),
    change: AccountChangeValue.change,
    reason: journalFieldRules.noteSchema,
  })

  static isConsistent(this: void, account: JournalAccountFields) {
    const codes = account.sub_accounts.map((sub) => sub.code)
    return (
      journalFieldRules.isValidPeriod(account) &&
      new Set(codes).size === codes.length &&
      (account.change.type === "voided") === (account.status === "voided")
    )
  }

  static readonly schema = AccountChangeValue.fieldsSchema.refine(
    AccountChangeValue.isConsistent,
    "inconsistent journal account",
  )
}
