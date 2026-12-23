import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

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

/** 実績値の一つの版。記録、訂正、取消を `action` で区別する。記録した時点の指標の版を指す。 */
export class ObjectiveMeasurementValue {
  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    indicator_id: z.uuid().lowercase(),
    /** 記録した時点の指標の版。訂正と取消でも変えない。 */
    indicator_revision: z.number().int().min(1).max(2147483647),
    /** 実績の時点。 */
    measured_on: z.iso.date().refine((value) => value >= "1900-01-01", "date out of range"),
    /** 十進の数の文字列。浮動小数点に変えずに保存し、比べる。負のゼロは書けない。 */
    value: z
      .string()
      .regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/)
      .refine((value) => !/^-0(\.0+)?$/.test(value), "negative zero"),
    /** 根拠の参照先。文書の識別子やURLを書く。 */
    evidence: z.string().trim().min(1).max(1000),
    /** 人が入力した値か、取り込んだ値か。取り込んだ値は出所と取り込んだ時点を持つ。 */
    source: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("manual") }),
      z.strictObject({
        kind: z.literal("import"),
        origin: z.string().trim().min(1).max(200),
        retrieved_at: z.iso.datetime(),
      }),
    ]),
    action: z.enum(["record", "correct", "void"]),
    /** 変えた理由。実績値は危険度が低いので省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })

  readonly id
  readonly expected_revision
  readonly indicator_id
  readonly indicator_revision
  readonly measured_on
  readonly value
  readonly evidence
  readonly source
  readonly action
  readonly reason?

  constructor(props: Props) {
    const change = ObjectiveMeasurementValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.indicator_id = change.indicator_id
    this.indicator_revision = change.indicator_revision
    this.measured_on = change.measured_on
    this.value = change.value
    this.evidence = change.evidence
    this.source = change.source
    this.action = change.action
    this.reason = change.reason
    Object.freeze(this.source)
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 同じ指標の同じ版を測るか。訂正と取消は、記録した時点の定義から離れられない。 */
  measuresSameIndicator(other: ObjectiveMeasurementValue) {
    return (
      this.indicator_id === other.indicator_id &&
      this.indicator_revision === other.indicator_revision
    )
  }

  /** 操作と理由のほかが同じか。取消の版は、実績値の内容を変えられない。 */
  hasSameResult(other: ObjectiveMeasurementValue) {
    return (
      this.id === other.id &&
      this.measuresSameIndicator(other) &&
      this.measured_on === other.measured_on &&
      this.value === other.value &&
      this.evidence === other.evidence &&
      sameJson(this.source, other.source)
    )
  }
}
