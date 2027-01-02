import { sameJson } from "@open-base/core/lib/utils"
import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  account_id: string
  balance_on: string
  amount_minor: number
  verification: z.infer<typeof sourceVerificationSchema>
  status: "recorded" | "voided"
  reason: string
}>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    account_id: z.uuid().lowercase(),
    balance_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
    /** 通貨の最小の単位の整数。当座の借越は負の額にする。 */
    amount_minor: z.number().int().min(-1_000_000_000_000_000).max(1_000_000_000_000_000),
    verification: sourceVerificationSchema,
    status: z.enum(["recorded", "voided"]),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((balance) => CashBalanceChangeValue.isConsistent(balance), "inconsistent cash balance")

/**
 * 人が確かめた、ある口座のある日の終わりの残高の一つの版。正本は銀行か現物にあるので、何で、いつ確かめたかを必ず持つ。
 */
export class CashBalanceChangeValue {
  readonly id
  readonly expected_revision
  readonly account_id
  readonly balance_on
  readonly amount_minor
  readonly verification
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.account_id = value.account_id
    this.balance_on = value.balance_on
    this.amount_minor = value.amount_minor
    this.verification = value.verification
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CashBalanceChangeValue) {
    return sameJson(this, other)
  }

  /** その日の残高を、その日より前には確かめられない。 */
  static isConsistent(this: void, balance: Pick<Props, "balance_on" | "verification">) {
    return balance.verification.checked_on >= balance.balance_on
  }
}
