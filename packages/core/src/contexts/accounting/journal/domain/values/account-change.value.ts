import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { JournalValidityValue } from "@open-base/core/accounting/journal/domain/values/journal-validity.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  code: string
  name: string
  /** 勘定科目の区分。資産、負債、純資産、収益、費用。 */
  category: "asset" | "liability" | "equity" | "revenue" | "expense"
  valid_from: string
  valid_until: string | null
  sub_accounts: { code: string; name: string; valid_from: string; valid_until: string | null }[]
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "voided" }
  reason: string
}>

/**
 * 勘定科目の一つの版。科目の番号と区分は導入先が決め、最初の版から変えない。
 * `valid_from` から `valid_until` の前日まで仕訳に使える。補助科目も同じく期間を持つ。
 */
export class AccountChangeValue {
  /** 番号の体系は導入先が決めるので、形だけを確かめる。 */
  private static readonly code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
  private static readonly text = z.string().trim().min(1).max(200)
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      code: AccountChangeValue.code,
      name: AccountChangeValue.text,
      category: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
      valid_from: AccountChangeValue.date,
      valid_until: AccountChangeValue.date.nullable(),
      sub_accounts: z
        .array(
          z
            .strictObject({
              code: AccountChangeValue.code,
              name: AccountChangeValue.text,
              valid_from: AccountChangeValue.date,
              valid_until: AccountChangeValue.date.nullable(),
            })
            .refine(JournalValidityValue.isValid, "sub account expires before it starts"),
        )
        .max(500),
      status: z.enum(["active", "voided"]),
      change: z.discriminatedUnion("type", [
        z.strictObject({ type: z.literal("registered") }),
        z.strictObject({ type: z.literal("updated") }),
        z.strictObject({ type: z.literal("voided") }),
      ]),
      reason: z.string().trim().min(1).max(1000),
    })
    .refine((value) => AccountChangeValue.isConsistent(value), "inconsistent journal account")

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

  static isConsistent(this: void, account: Props) {
    const codes = account.sub_accounts.map((sub) => sub.code)

    return (
      JournalValidityValue.isValid(account) &&
      new Set(codes).size === codes.length &&
      (account.change.type === "voided") === (account.status === "voided")
    )
  }

  /** 残高を持つ側。資産と費用は借方、負債、純資産、収益は貸方。 */
  get normalSide(): "debit" | "credit" {
    return this.category === "asset" || this.category === "expense" ? "debit" : "credit"
  }

  /** 科目と補助科目がその日に使えるか。取り消した科目は使えない。 */
  isUsableOn(subAccountCode: string | null, date: string) {
    if (this.status !== "active" || !new JournalValidityValue(this).includes(date)) {
      return false
    }

    if (subAccountCode === null) {
      return true
    }

    const sub = this.sub_accounts.find((item) => item.code === subAccountCode)

    return sub !== undefined && new JournalValidityValue(sub).includes(date)
  }

  /** その月のうち少なくとも一日、科目に計上できるか。終了日は使えない。 */
  isUsableInMonth(month: string) {
    return (
      this.status === "active" &&
      this.valid_from.slice(0, 7) <= month &&
      (this.valid_until === null || this.valid_until > `${month}-01`)
    )
  }

  /** 前の版で使っていた補助科目の番号を、一つも消していないか。 */
  keepsSubAccountsOf(previous: AccountChangeValue) {
    const codes = new Set(this.sub_accounts.map((sub) => sub.code))

    return previous.sub_accounts.every((sub) => codes.has(sub.code))
  }

  /** 前の版と内容が同じか。取消の版は内容を変えない。 */
  hasSameContent(other: AccountChangeValue) {
    return sameJson(this.content, other.content)
  }

  private get content() {
    return omitKeys(this, ["expected_revision", "status", "change", "reason"])
  }
}
