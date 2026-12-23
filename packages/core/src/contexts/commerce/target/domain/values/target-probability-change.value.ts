import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  starts_on: string
  ends_on: string
  rates: { lead: number; qualified: number; negotiating: number }
  action: "define" | "revise"
  reason?: string | undefined
}>

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 段階ごとの確度。0から100の整数の百分率。 */
const rate = z.number().int().min(0).max(100)

const schema = z
  .strictObject({
    id,
    expected_revision: expectedRevision,
    starts_on: date,
    ends_on: date,
    rates: z.strictObject({ lead: rate, qualified: rate, negotiating: rate }),
    action: z.enum(["define", "revise"]),
    reason,
  })
  .refine((value) => value.starts_on <= value.ends_on, "invalid period")

/**
 * 期間の確度の一つの版。期間は一つの確度に一つで、登録した後は変えない。見通しは目標と同じ期間の確度の最新の版を使う。
 */
export class TargetProbabilityChangeValue {
  readonly id
  readonly expected_revision
  readonly starts_on
  readonly ends_on
  readonly rates
  readonly action
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.rates = value.rates
    this.action = value.action
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: TargetProbabilityChangeValue) {
    return sameJson(this, other)
  }
}
