import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const id = z.uuid().lowercase()
const revision = z.number().int().min(1).max(2147483647)
const expectedRevision = z.number().int().min(0).max(2147483646)
/** 変えた理由。目標と指標は危険度が低いので省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(1000).optional()
const unique = (values: readonly string[]) => new Set(values).size === values.length

/** 一つの目標に指定できる閲覧者の上限。 */
export const MAX_OBJECTIVE_VIEWERS = 50
/** 上位の目標をたどれる段数の上限。会社の目標から数えて、この段数を超える組織の目標は作れない。 */
export const MAX_OBJECTIVE_DEPTH = 5
/** 指標の値の小数点以下の桁数の上限。 */
export const MAX_INDICATOR_SCALE = 6

/**
 * 十進の数を文字列で持つ。整数部は15桁まで、小数部は6桁まで。浮動小数点に変えずに保存し、比べる。
 * 負のゼロは書けない。小数部の桁数は指標の `scale` と一致させる。
 */
export const decimalSchema = z
  .string()
  .regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/)
  .refine((value) => !/^-0(\.0+)?$/.test(value), "negative zero")

/** 十進の文字列の小数部の桁数。 */
export const decimalScale = (value: string) => {
  const dot = value.indexOf(".")
  return dot === -1 ? 0 : value.length - dot - 1
}

/** 参照する目標の版。最新の版が有効で、参照する人が閲覧できることを保存と同じバッチで確かめる。 */
export const objectiveReferenceSchema = z.strictObject({ id, revision })
export type ObjectiveReference = z.infer<typeof objectiveReferenceSchema>

/**
 * 閲覧の範囲。作成者と責任者は常に閲覧できる。`viewer_ids` は明示した閲覧者の従業員、`organization` は担当の組織を
 * 主務とする従業員にも見せるか。既定はどちらも無い、最も狭い範囲。
 */
export const objectiveVisibilitySchema = z.strictObject({
  organization: z.boolean(),
  viewer_ids: z.array(id).max(MAX_OBJECTIVE_VIEWERS).refine(unique, "duplicate viewer"),
})
export type ObjectiveVisibility = z.infer<typeof objectiveVisibilitySchema>

export const objectiveFieldsSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  /** 会社の目標か組織の目標か。登録した後は変えない。 */
  level: z.enum(["company", "organization"]),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(3000),
  /** 担当の組織。 */
  organization_id: id,
  /** 責任者の従業員。 */
  owner_id: id,
  starts_on: date,
  ends_on: date,
  /** 上位の目標。組織の目標だけが持てる。 */
  parent: objectiveReferenceSchema.nullable(),
  visibility: objectiveVisibilitySchema.default({ organization: false, viewer_ids: [] }),
  action: z.enum(["register", "amend", "close", "cancel"]),
  reason,
})

/** 期間は始まりの日から終わりの日まで。会社の目標は上位の目標を持たず、目標は自分を上位にできない。 */
export const isWellFormedObjective = (value: z.infer<typeof objectiveFieldsSchema>) =>
  value.starts_on <= value.ends_on &&
  (value.level === "organization" || value.parent === null) &&
  value.parent?.id !== value.id

/** 会社か組織の目標の一つの版。登録、変更、閉じる、取り消すを `action` で区別する。 */
export const objectiveCommandSchema = objectiveFieldsSchema.refine(
  isWellFormedObjective,
  "invalid objective",
)
export type ObjectiveCommand = z.infer<typeof objectiveCommandSchema>

export const objectiveIndicatorFieldsSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  /** 測る目標。定義した後は変えない。 */
  objective_id: id,
  name: z.string().trim().min(1).max(200),
  /** 何を数えるかの定義。 */
  definition: z.string().trim().min(1).max(3000),
  /** 単位。人、%、件など。 */
  unit: z.string().trim().min(1).max(50),
  /** 測り方。集計の対象、時点、出所を書く。 */
  method: z.string().trim().min(1).max(3000),
  /** 値の小数点以下の桁数。目標値と実績値はこの桁数で書く。 */
  scale: z.number().int().min(0).max(MAX_INDICATOR_SCALE),
  target: decimalSchema,
  action: z.enum(["define", "revise", "retire"]),
  reason,
})

/** 指標の一つの版。目標値は指標の桁数で書く。 */
export const objectiveIndicatorCommandSchema = objectiveIndicatorFieldsSchema.refine(
  (value) => decimalScale(value.target) === value.scale,
  "target scale",
)
export type ObjectiveIndicatorCommand = z.infer<typeof objectiveIndicatorCommandSchema>

/**
 * 実績値の出所。人が入力した値か、別の業務や外部から取り込んだ値か。取り込んだ値は出所と取り込んだ時点を残す。
 */
export const measurementSourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("manual") }),
  z.strictObject({
    kind: z.literal("import"),
    origin: z.string().trim().min(1).max(200),
    retrieved_at: z.iso.datetime(),
  }),
])

/** 実績値の一つの版。記録、訂正、取消を `action` で区別する。記録した時点の指標の版を指す。 */
export const objectiveMeasurementCommandSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  indicator_id: id,
  /** 記録した時点の指標の版。訂正と取消でも変えない。 */
  indicator_revision: revision,
  /** 実績の時点。 */
  measured_on: date,
  value: decimalSchema,
  /** 根拠の参照先。文書の識別子やURLを書く。 */
  evidence: z.string().trim().min(1).max(1000),
  source: measurementSourceSchema,
  action: z.enum(["record", "correct", "void"]),
  reason,
})
export type ObjectiveMeasurementCommand = z.infer<typeof objectiveMeasurementCommandSchema>
