import { z } from "zod"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

/** 変えた理由。目標と指標は危険度が低いので省ける。 */
const reason = z.string().trim().min(1).max(1000).optional()

/** 指標の値の小数点以下の桁数の上限。 */
const MAX_INDICATOR_SCALE = 6

/** 十進の数の文字列。整数部は15桁まで、小数部は6桁まで。負のゼロは書けない。 */
const decimal = z
  .string()
  .regex(/^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/)
  .refine((value) => !/^-0(\.0+)?$/.test(value), "negative zero")

/** 指標の一つの版。目標値は指標の桁数で書く。 */
export const objectiveIndicatorInputSchema = z
  .strictObject({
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
    target: decimal,
    action: z.enum(["define", "revise", "retire"]),
    reason,
  })
  .refine(ObjectiveIndicatorValue.isWellFormed, "target scale")
