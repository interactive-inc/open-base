import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kind: "ordinary" | "checking" | "savings" | "cash" | "other"
  bank: { name: string; branch_name: string | null } | null
  number_last4: string | null
  currency: string
  status: "active" | "closed"
  reason: string
}>

const text = z.string().trim().min(1).max(200)

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    /** 普通（ordinary）、当座（checking）、定期と貯蓄（savings）、手元の現金（cash）、電子マネーなど（other）。 */
    kind: z.enum(["ordinary", "checking", "savings", "cash", "other"]),
    bank: z.strictObject({ name: text, branch_name: text.nullable() }).nullable(),
    number_last4: z
      .string()
      .regex(/^\d{4}$/)
      .nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    status: z.enum(["active", "closed"]),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((account) => CashAccountChangeValue.isConsistent(account), "inconsistent cash account")

/**
 * 自社がお金を置く所の一つの版。番号は、人が見分けるための下4桁だけを持つ。全体は見通しに要らず、漏れたときに取り消せない。
 */
export class CashAccountChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly kind
  readonly bank
  readonly number_last4
  readonly currency
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.kind = value.kind
    this.bank = value.bank
    this.number_last4 = value.number_last4
    this.currency = value.currency
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CashAccountChangeValue) {
    return sameJson(this, other)
  }

  /** 手元の現金には銀行と番号が無く、ほかには銀行か事業者の名前があるか。 */
  static isConsistent(this: void, account: Pick<Props, "kind" | "bank" | "number_last4">) {
    return account.kind === "cash"
      ? account.bank === null && account.number_last4 === null
      : account.bank !== null
  }
}
