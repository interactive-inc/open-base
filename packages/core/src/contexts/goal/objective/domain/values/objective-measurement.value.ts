import { z } from "zod"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"

export type ObjectiveMeasurementCommand = Props

type Props = Readonly<{
  id: string
  expected_revision: number
  indicator_id: string
  indicator_revision: number
  measured_on: string
  value: string
  evidence: string
  source: { kind: "manual" } | { kind: "import"; origin: string; retrieved_at: string }
  action: "void" | "record" | "correct"
  reason?: string | undefined
}>

export class ObjectiveMeasurementValue {
  readonly id
  readonly expected_revision
  readonly indicator_id
  readonly indicator_revision
  readonly measured_on
  readonly value
  readonly evidence
  readonly source
  readonly action
  declare readonly reason?: Props["reason"]

  constructor(props: Props) {
    const value = ObjectiveMeasurementValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.indicator_id = value.indicator_id
    this.indicator_revision = value.indicator_revision
    this.measured_on = value.measured_on
    this.value = value.value
    this.evidence = value.evidence
    this.source = value.source
    this.action = value.action

    if (value.reason !== undefined) {
      this.reason = value.reason
    }

    Object.freeze(this)
  }

  /**
   * 実績値の出所。人が入力した値か、別の業務や外部から取り込んだ値か。取り込んだ値は出所と取り込んだ時点を残す。
   */
  static readonly measurementSourceSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("manual") }),
    z.strictObject({
      kind: z.literal("import"),
      origin: z.string().trim().min(1).max(200),
      retrieved_at: z.iso.datetime(),
    }),
  ])

  /** 実績値の一つの版。記録、訂正、取消を `action` で区別する。記録した時点の指標の版を指す。 */
  static readonly schema = z.strictObject({
    id: objectiveFieldsRules.id,
    expected_revision: objectiveFieldsRules.expectedRevision,
    indicator_id: objectiveFieldsRules.id,
    /** 記録した時点の指標の版。訂正と取消でも変えない。 */
    indicator_revision: objectiveFieldsRules.revision,
    /** 実績の時点。 */
    measured_on: objectiveFieldsRules.date,
    value: objectiveFieldsRules.decimalSchema,
    /** 根拠の参照先。文書の識別子やURLを書く。 */
    evidence: z.string().trim().min(1).max(1000),
    source: ObjectiveMeasurementValue.measurementSourceSchema,
    action: z.enum(["record", "correct", "void"]),
    reason: objectiveFieldsRules.reason,
  })
}
