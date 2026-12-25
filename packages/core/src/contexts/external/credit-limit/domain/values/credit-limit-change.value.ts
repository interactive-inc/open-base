import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  currency: string
  limit_minor: number
  effective_on: string
  review_on: string | null
  basis: string
  status: "requested" | "approved" | "withdrawn"
  application_number: number | null
  reason: string
}>

const id = z.uuid().lowercase()

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    counterparty_id: id,
    counterparty_revision: z.number().int().min(1).max(2147483647),
    /** 一覧と帳票に一行で出すので、200字まで。 */
    counterparty_name: z.string().trim().min(1).max(200),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** 0 は、掛けでは売らないと決めたことを表す。 */
    limit_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    effective_on: z.iso.date(),
    review_on: z.iso.date().nullable(),
    /** その額にする根拠。承認する人が読む。 */
    basis: z.string().trim().min(1),
    status: z.enum(["requested", "approved", "withdrawn"]),
    application_number: z.number().int().positive().max(2147483647).nullable(),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((limit) => CreditLimitChangeValue.isConsistent(limit), "inconsistent credit limit")

/**
 * 与信の限度額の一つの版。取引先に掛けで売ってよい額（`limit_minor`、通貨の最小の単位）と、その額が効く日、見直す日、根拠を
 * 持つ。状態は、申請した（requested）、承認された（approved）、取り下げた（withdrawn）のどれか。取引先は、承認する人が読む名前を
 * 固定するため、版と名前とともに指す。
 */
export class CreditLimitChangeValue {
  readonly id
  readonly expected_revision
  readonly counterparty_id
  readonly counterparty_revision
  readonly counterparty_name
  readonly currency
  readonly limit_minor
  readonly effective_on
  readonly review_on
  readonly basis
  readonly status
  readonly application_number
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.counterparty_id = value.counterparty_id
    this.counterparty_revision = value.counterparty_revision
    this.counterparty_name = value.counterparty_name
    this.currency = value.currency
    this.limit_minor = value.limit_minor
    this.effective_on = value.effective_on
    this.review_on = value.review_on
    this.basis = value.basis
    this.status = value.status
    this.application_number = value.application_number
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 承認する人が判断する内容。承認の記録と取り下げでは変えない。 */
  get terms() {
    return {
      counterparty_id: this.counterparty_id,
      counterparty_revision: this.counterparty_revision,
      counterparty_name: this.counterparty_name,
      currency: this.currency,
      limit_minor: this.limit_minor,
      effective_on: this.effective_on,
      review_on: this.review_on,
      basis: this.basis,
    }
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CreditLimitChangeValue) {
    return sameJson(this, other)
  }

  /** 見直す日が効く日より前でなく、承認されていない版が承認の番号を持たないか。 */
  static isConsistent(
    this: void,
    limit: Pick<Props, "effective_on" | "review_on" | "status" | "application_number">,
  ) {
    return (
      (limit.review_on === null || limit.review_on >= limit.effective_on) &&
      (limit.status === "approved" || limit.application_number === null)
    )
  }
}
