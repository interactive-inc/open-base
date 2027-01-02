import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  project_id: string | null
  hourly_yen: number
  effective_on: string
  status: "active" | "withdrawn"
  reason: string
}>

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  /** null は会社に共通の単価。 */
  project_id: z.uuid().lowercase().nullable(),
  /** 一時間を1億円までにし、分と掛けた合計が安全な整数に収まるようにする。 */
  hourly_yen: z.number().int().positive().max(100_000_000),
  effective_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
  status: z.enum(["active", "withdrawn"]),
  /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
  reason: z.string().trim().min(1).max(1000),
})

/**
 * 工数を原価に直す標準の時間単価の一つの版。会社に共通の単価か、一つの案件だけの単価で、効く日を持つ。個人の給与を
 * 推測できる値を持たないように、従業員は指さない。
 */
export class LaborRateChangeValue {
  readonly id
  readonly expected_revision
  readonly project_id
  readonly hourly_yen
  readonly effective_on
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.project_id = value.project_id
    this.hourly_yen = value.hourly_yen
    this.effective_on = value.effective_on
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: LaborRateChangeValue) {
    return sameJson(this, other)
  }
}
