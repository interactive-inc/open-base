import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  account_id: string
  moved_on: string
  amount_minor: number
  description: string
  payment_request_id: string | null
  status: "recorded" | "voided"
  reason: string
}>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    account_id: z.uuid().lowercase(),
    moved_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
    /** 通貨の最小の単位の整数。入金は正、出金は負の額にする。 */
    amount_minor: z
      .number()
      .int()
      .min(-1_000_000_000_000_000)
      .max(1_000_000_000_000_000)
      .refine((value) => value !== 0, "zero movement"),
    description: z.string().trim().min(1).max(200),
    /** この出金で払った支払依頼。 */
    payment_request_id: z.uuid().lowercase().nullable(),
    status: z.enum(["recorded", "voided"]),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (movement) => CashMovementChangeValue.isConsistent(movement),
    "inconsistent cash movement",
  )

/** 口座のお金が動いた事実の一つの版。送金を頼むものではなく、動いた後に書く。 */
export class CashMovementChangeValue {
  readonly id
  readonly expected_revision
  readonly account_id
  readonly moved_on
  readonly amount_minor
  readonly description
  readonly payment_request_id
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.account_id = value.account_id
    this.moved_on = value.moved_on
    this.amount_minor = value.amount_minor
    this.description = value.description
    this.payment_request_id = value.payment_request_id
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: CashMovementChangeValue) {
    return sameJson(this, other)
  }

  /** 支払依頼を指すのは、出金だけか。 */
  static isConsistent(this: void, movement: Pick<Props, "amount_minor" | "payment_request_id">) {
    return movement.payment_request_id === null || movement.amount_minor < 0
  }
}
