import { z } from "zod"
import { healthFieldsRules } from "@open-base/core/safety/health/lib/health-fields-rules"

export type HealthScope = (typeof HEALTH_SCOPES)[number]

export type HealthDesignationChange = z.infer<typeof healthDesignationChangeSchema>

export type HealthDesignationStatus = (typeof HEALTH_DESIGNATION_STATUSES)[number]

export type HealthDesignation = z.infer<typeof healthDesignationSchema>

/**
 * 担当者が受け持つ記録の範囲。健康診断、面接指導、ストレスチェック。指定はこの範囲の記録だけを読み書きさせる。
 */
const HEALTH_SCOPES = ["checkup", "interview", "stress_check"] as const

/**
 * 担当者の立場。産業医、衛生管理者、人事の担当者、その他の事務の担当者。立場は記録するだけで、読める範囲は
 * 受け持つ範囲（`scopes`）で決まる。
 */
const HEALTH_HANDLER_ROLES = [
  "occupational_physician",
  "health_supervisor",
  "personnel_staff",
  "other_staff",
] as const

/**
 * 担当者の指定の変更。案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除。指定はSystemの申請の
 * 番号で、案を書いた人が申請し別の人が承認したことを確かめる。解除は読める人を減らすだけなので承認を求めない。
 */
const healthDesignationChangeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("proposed") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({
    type: z.literal("designated"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("acknowledged") }),
  z.strictObject({ type: z.literal("released") }),
])

const HEALTH_DESIGNATION_STATUSES = ["proposed", "withdrawn", "designated", "released"] as const

/**
 * 健康の情報の担当者の指定の版。指定する従業員、立場、受け持つ範囲は最初の版から変えない。受諾した日は指定された
 * 本人が受諾した版で決まり、その後の版でも変えない。
 */
const healthDesignationSchema = z.strictObject({
  id: healthFieldsRules.id,
  expected_revision: healthFieldsRules.revision,
  employee_id: healthFieldsRules.id,
  role: z.enum(HEALTH_HANDLER_ROLES),
  scopes: healthFieldsRules.distinct(z.enum(HEALTH_SCOPES), HEALTH_SCOPES.length).min(1),
  status: z.enum(HEALTH_DESIGNATION_STATUSES),
  acknowledged_on: healthFieldsRules.date.nullable(),
  change: healthDesignationChangeSchema,
  reason: healthFieldsRules.text(1000),
})
export const healthDesignationRules = Object.freeze({
  HEALTH_SCOPES,
  HEALTH_HANDLER_ROLES,
  healthDesignationChangeSchema,
  HEALTH_DESIGNATION_STATUSES,
  healthDesignationSchema,
})
