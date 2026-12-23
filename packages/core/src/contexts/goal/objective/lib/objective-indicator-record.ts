import { z } from "zod"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"

/**
 * 指標の台帳の一行に保存する記録の形。保存済みの行を読むための約束なので、入力の規則を変えてもこの形は変えない。
 * `expected_revision` は一つ前の版の番号を表す。
 */
export const objectiveIndicatorRecordSchema = z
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
    status: z.enum(["active", "retired"]),
  })
  .refine(
    (value) => objectiveFieldsRules.decimalScale(value.target) === value.scale,
    "target scale",
  )

export type ObjectiveIndicatorRecord = z.infer<typeof objectiveIndicatorRecordSchema>
