import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"
import { WhistleblowingSubmissionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-submission.value"

export type WhistleblowingDesignationChange = z.infer<typeof whistleblowingDesignationChangeSchema>

export type WhistleblowingDesignationStatus = (typeof WHISTLEBLOWING_DESIGNATION_STATUSES)[number]

export type WhistleblowingDesignation = z.infer<typeof whistleblowingDesignationSchema>

/**
 * 担当者の指定の変更。案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除の案、解除の案の取り下げ、
 * 承認を受けた解除。指定と解除はSystemの申請の番号で、案を書いた人が申請し別の人が承認したことを確かめる。
 */
const whistleblowingDesignationChangeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("proposed") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({
    type: z.literal("designated"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("acknowledged") }),
  z.strictObject({ type: z.literal("release_proposed") }),
  z.strictObject({ type: z.literal("release_withdrawn") }),
  z.strictObject({
    type: z.literal("released"),
    application_number: z.number().int().positive().max(2147483647),
  }),
])

/** 指定の状態。案、取り下げ、指定、解除の案、解除。 */
const WHISTLEBLOWING_DESIGNATION_STATUSES = [
  "proposed",
  "withdrawn",
  "designated",
  "release_proposed",
  "released",
] as const

/**
 * 担当者（公益通報対応業務従事者）の指定の版。指定する従業員と受け持つ種類は最初の版から変えない。受け持ちを
 * 変えるときは解除して指定し直す。受諾した日は指定された本人が受諾した版で決まり、その後の版でも変えない。
 */
const whistleblowingDesignationSchema = z.strictObject({
  id: whistleblowingFieldsRules.id,
  expected_revision: whistleblowingFieldsRules.revision,
  employee_id: whistleblowingFieldsRules.id,
  kinds: whistleblowingFieldsRules
    .distinct(
      z.enum(WhistleblowingSubmissionValue.WHISTLEBLOWING_KINDS),
      WhistleblowingSubmissionValue.WHISTLEBLOWING_KINDS.length,
    )
    .min(1),
  status: z.enum(WHISTLEBLOWING_DESIGNATION_STATUSES),
  acknowledged_on: whistleblowingFieldsRules.date.nullable(),
  change: whistleblowingDesignationChangeSchema,
  reason: whistleblowingFieldsRules.text(1000),
})
export const whistleblowingDesignationRules = Object.freeze({
  whistleblowingDesignationChangeSchema,
  WHISTLEBLOWING_DESIGNATION_STATUSES,
  whistleblowingDesignationSchema,
})
