import { z } from "zod"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"

/** 会社か組織の目標の一つの版。登録、変更、閉じる、取り消すを `action` で区別する。 */
export const objectiveInputSchema = z
  .strictObject({
    id: objectiveFieldsRules.id,
    expected_revision: objectiveFieldsRules.expectedRevision,
    /** 会社の目標か組織の目標か。登録した後は変えない。 */
    level: z.enum(["company", "organization"]),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(3000),
    /** 担当の組織。 */
    organization_id: objectiveFieldsRules.id,
    /** 責任者の従業員。 */
    owner_id: objectiveFieldsRules.id,
    starts_on: objectiveFieldsRules.date,
    ends_on: objectiveFieldsRules.date,
    /** 上位の目標とその版。組織の目標だけが持てる。 */
    parent: z
      .strictObject({ id: objectiveFieldsRules.id, revision: objectiveFieldsRules.revision })
      .nullable(),
    /** 閲覧の範囲。省くと作成者と責任者だけが閲覧できる。 */
    visibility: z
      .strictObject({
        organization: z.boolean(),
        viewer_ids: z
          .array(objectiveFieldsRules.id)
          .max(objectiveFieldsRules.MAX_OBJECTIVE_VIEWERS)
          .refine(objectiveFieldsRules.unique, "duplicate viewer"),
      })
      .default({ organization: false, viewer_ids: [] }),
    action: z.enum(["register", "amend", "close", "cancel"]),
    reason: objectiveFieldsRules.reason,
  })
  .refine(objectiveFieldsRules.isWellFormedObjective, "invalid objective")

/** 指標の一つの版。目標値は指標の桁数で書く。 */
export const objectiveIndicatorInputSchema = z
  .strictObject({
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
  .refine(
    (value) => objectiveFieldsRules.decimalScale(value.target) === value.scale,
    "target scale",
  )

/** 実績値の一つの版。記録、訂正、取消を `action` で区別する。 */
export const objectiveMeasurementInputSchema = z.strictObject({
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
  reason: objectiveFieldsRules.reason,
})
