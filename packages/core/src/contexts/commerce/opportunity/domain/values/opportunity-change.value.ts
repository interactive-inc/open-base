import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"
import type { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  customer_id: string | null
  stage_id: string
  close_on: string | null
  amount_yen: number | null
  loss_reason?: string | undefined
  reason?: string | undefined
}>

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z.string().trim().min(1).max(200),
  customer_id: z.uuid().nullable(),
  /** 今いる段階。 */
  stage_id: z.uuid().lowercase(),
  /** 進行中の商談では受注か失注になる見込みの日、終わった商談ではその日。 */
  close_on: z.iso.date().nullable(),
  /** 見込みの金額。円の整数。未定なら null。営業目標の見込みは、この額に段階の確度を掛けて数える。 */
  amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  /** 失注の理由。失注の段階のときだけ書ける。 */
  loss_reason: z.string().trim().min(1).optional(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})

/** 利用者が送る商談の一つの版。段階の終わりの種類で決まる規則は、商談の `OpportunityEntity` が確かめる。 */
export class OpportunityChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly customer_id
  readonly stage_id
  readonly close_on
  readonly amount_yen
  readonly loss_reason
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.customer_id = value.customer_id
    this.stage_id = value.stage_id
    this.close_on = value.close_on
    this.amount_yen = value.amount_yen
    this.loss_reason = value.loss_reason
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 取引先が利用中かを確かめる版か。取引先を決めるときと、失注でない段階へ移すときに確かめる。 */
  needsActiveCustomer(previous: OpportunityChangeValue | null, stage: OpportunityStageChangeValue) {
    if (this.customer_id === null) {
      return false
    }

    return (
      this.customer_id !== previous?.customer_id ||
      (this.stage_id !== previous.stage_id && stage.outcome !== "lost")
    )
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OpportunityChangeValue) {
    return sameJson(this, other)
  }
}
