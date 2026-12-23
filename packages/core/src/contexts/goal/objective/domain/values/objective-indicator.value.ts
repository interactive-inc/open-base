import { z } from "zod"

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

/** 指標の一つの版。目標値は指標の桁数で書く。 */
export class ObjectiveIndicatorValue {
  /** 値の小数点以下の桁数の上限。 */
  private static readonly MAX_SCALE = 6

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      /** 測る目標。定義した後は変えない。 */
      objective_id: z.uuid().lowercase(),
      name: z.string().trim().min(1).max(200),
      /** 何を数えるかの定義。 */
      definition: z.string().trim().min(1).max(3000),
      /** 単位。人、%、件など。 */
      unit: z.string().trim().min(1).max(50),
      /** 測り方。集計の対象、時点、出所を書く。 */
      method: z.string().trim().min(1).max(3000),
      /** 値の小数点以下の桁数。目標値と実績値はこの桁数で書く。 */
      scale: z.number().int().min(0).max(ObjectiveIndicatorValue.MAX_SCALE),
      /** 十進の数の文字列。浮動小数点に変えずに保存し、比べる。負のゼロは書けない。 */
      target: z
        .string()
        .regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/)
        .refine((value) => !/^-0(\.0+)?$/.test(value), "negative zero"),
      action: z.enum(["define", "revise", "retire"]),
      /** 変えた理由。指標は危険度が低いので省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(1000).optional(),
    })
    .refine(ObjectiveIndicatorValue.isWellFormed, "target scale")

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
  readonly reason?

  constructor(props: Props) {
    const change = ObjectiveIndicatorValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.objective_id = change.objective_id
    this.name = change.name
    this.definition = change.definition
    this.unit = change.unit
    this.method = change.method
    this.scale = change.scale
    this.target = change.target
    this.action = change.action
    this.reason = change.reason
    Object.freeze(this)
  }

  /** 目標値の小数部の桁数が、指標の桁数と一致するか。 */
  static isWellFormed(this: void, props: Readonly<{ scale: number; target: string }>) {
    const dot = props.target.indexOf(".")

    return (dot === -1 ? 0 : props.target.length - dot - 1) === props.scale
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 実績値を、目標値と同じ桁数で書いているか。桁数をそろえ、文字列のまま比べられるようにする。 */
  isWrittenToScale(measured: string) {
    return ObjectiveIndicatorValue.isWellFormed({ scale: this.scale, target: measured })
  }

  /** 操作と理由のほかが同じか。廃止の版は、定義と目標値を変えられない。 */
  hasSameDefinition(other: ObjectiveIndicatorValue) {
    return (
      this.id === other.id &&
      this.objective_id === other.objective_id &&
      this.name === other.name &&
      this.definition === other.definition &&
      this.unit === other.unit &&
      this.method === other.method &&
      this.scale === other.scale &&
      this.target === other.target
    )
  }
}
