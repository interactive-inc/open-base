import { WorkingConditionsValue } from "@open-base/core/recruitment/recruitment/domain/values/working-conditions.value"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  conditions: {
    employer: string
    duties: string
    duties_scope: string
    work_place: string
    work_place_scope: string
    contract:
      | { type: "indefinite" }
      | {
          type: "fixed"
          term: string
          renewal: string
          renewal_limit: string | null
          conversion: string | null
        }
    part_time: boolean
    dispatch: boolean
    trial_period: string | null
    hours: string
    holidays: string
    wages: string
    insurance: string
    smoking: string
    non_regular: {
      pay_raise: boolean
      retirement_allowance: boolean
      bonus: boolean
      consultation_contact: string
      treatment_explanation: string
    } | null
  }
  stages: string[]
  selectors: string[]
  retention_days: number
  status: "closed" | "open"
  change:
    | { type: "opened" }
    | { type: "revised" }
    | { type: "corrected" }
    | { type: "closed" }
    | { type: "reopened" }
  reason: string
}>

/** 変更の種類ごとの、変更の後の状態。 */
const STATUS_BY_CHANGE: Readonly<Record<Props["change"]["type"], readonly Props["status"][]>> = {
  opened: ["open"],
  revised: ["open"],
  corrected: ["open", "closed"],
  closed: ["closed"],
  reopened: ["open"],
}

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("opened") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("closed") }),
  z.strictObject({ type: z.literal("reopened") }),
])

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    stages: z.array(z.string().trim().min(1).max(100)).min(1).max(10),
    selectors: z
      .array(z.string().regex(/^\S{1,128}$/))
      .min(1)
      .max(50),
    retention_days: z.number().int().min(1).max(3650),
    status: z.enum(["open", "closed"]),
    change: changeSchema,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((value) => PostingChangeValue.isConsistent(value), "inconsistent posting")

/**
 * 求人の一つの版。明示する労働条件、選考の段階、選考に関わる従業員、選考を終えてから
 * 候補者の情報を消去するまでの日数を持つ。
 */
export class PostingChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly conditions
  readonly stages
  readonly selectors
  readonly retention_days
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(omitKeys(props, ["conditions"]))

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.conditions = new WorkingConditionsValue(props.conditions)
    this.stages = value.stages
    this.selectors = value.selectors
    this.retention_days = value.retention_days
    this.status = value.status
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: PostingChangeValue) {
    return sameJson(this, other)
  }

  /** 版の記録の項目と状態を除いて、求人の内容が同じか。 */
  hasSameContent(other: PostingChangeValue) {
    const kinds = ["expected_revision", "change", "reason", "status"] as const

    return sameJson(omitKeys(this, kinds), omitKeys(other, kinds))
  }

  /** 一つの版の中で成り立つ規則。段階と選考に関わる人は重ならず、状態は変更の種類に合う。 */
  static isConsistent(
    this: void,
    posting: Readonly<{
      stages: readonly string[]
      selectors: readonly string[]
      status: Props["status"]
      change: Props["change"]
    }>,
  ) {
    return (
      new Set(posting.stages).size === posting.stages.length &&
      new Set(posting.selectors).size === posting.selectors.length &&
      STATUS_BY_CHANGE[posting.change.type].includes(posting.status)
    )
  }
}
