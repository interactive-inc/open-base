import { z } from "zod"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"

export type ObjectiveIndicatorCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  objective_id: string
  name: string
  definition: string
  unit: string
  method: string
  scale: number
  target: string
  action: "define" | "revise" | "retire"
  reason?: string | undefined
}>

export class ObjectiveIndicatorValue {
  readonly id
  readonly expected_revision
  readonly objective_id
  readonly name
  readonly definition
  readonly unit
  readonly method
  readonly scale
  readonly target
  readonly action
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ObjectiveIndicatorValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.objective_id = value.objective_id
    this.name = value.name
    this.definition = value.definition
    this.unit = value.unit
    this.method = value.method
    this.scale = value.scale
    this.target = value.target
    this.action = value.action

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  static readonly objectiveIndicatorFieldsSchema = z.strictObject({
    id: objectiveFieldsRules.id,
    expected_revision: objectiveFieldsRules.expectedRevision,
    /** 測る目標。定義した後は変えない。 */
    objective_id: objectiveFieldsRules.id,
    name: z.string().trim().min(1).max(200),
    /** 何を数えるかの定義。 */
    definition: z.string().trim().min(1).max(3000),
    /** 単位。人、%、件など。 */
    unit: z.string().trim().min(1).max(50),
    /** 測り方。集計の対象、時点、出所を書く。 */
    method: z.string().trim().min(1).max(3000),
    /** 値の小数点以下の桁数。目標値と実績値はこの桁数で書く。 */
    scale: z.number().int().min(0).max(objectiveFieldsRules.MAX_INDICATOR_SCALE),
    target: objectiveFieldsRules.decimalSchema,
    action: z.enum(["define", "revise", "retire"]),
    reason: objectiveFieldsRules.reason,
  })

  /** 指標の一つの版。目標値は指標の桁数で書く。 */
  static readonly schema = ObjectiveIndicatorValue.objectiveIndicatorFieldsSchema.refine(
    (value) => objectiveFieldsRules.decimalScale(value.target) === value.scale,
    "target scale",
  )
}
