import { z } from "zod"
import { workingConditionsRules } from "@open-base/core/talent/recruitment/lib/working-conditions-rules"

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
    const value = PostingChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.conditions = value.conditions
    this.stages = value.stages
    this.selectors = value.selectors
    this.retention_days = value.retention_days
    this.status = value.status
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("opened") }),
    z.strictObject({ type: z.literal("revised") }),
    z.strictObject({ type: z.literal("corrected") }),
    z.strictObject({ type: z.literal("closed") }),
    z.strictObject({ type: z.literal("reopened") }),
  ])

  private static readonly STATUS_BY_CHANGE = {
    opened: ["open"],
    revised: ["open"],
    corrected: ["open", "closed"],
    closed: ["closed"],
    reopened: ["open"],
  } as const

  /**
   * 求人の一つの版。明示する労働条件、選考の段階、選考に関わる従業員、選考を終えてから
   * 候補者の情報を消去するまでの日数を持つ。
   */
  static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: z.string().trim().min(1).max(200),
      conditions: workingConditionsRules.schema,
      stages: z.array(z.string().trim().min(1).max(100)).min(1).max(10),
      selectors: z.array(z.uuid().lowercase()).min(1).max(50),
      retention_days: z.number().int().min(1).max(3650),
      status: z.enum(["open", "closed"]),
      change: PostingChangeValue.change,
      reason: z.string().trim().min(1).max(1000),
    })
    .refine(
      (posting) =>
        new Set(posting.stages).size === posting.stages.length &&
        new Set(posting.selectors).size === posting.selectors.length &&
        (PostingChangeValue.STATUS_BY_CHANGE[posting.change.type] as readonly string[]).includes(
          posting.status,
        ),
      "inconsistent posting",
    )
}
