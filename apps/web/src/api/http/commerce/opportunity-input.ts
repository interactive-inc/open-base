import { z } from "zod"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

/** 会社の従業員と組織の単位のIDの形。 */
const workforceId = z.string().regex(/^\S{1,128}$/)

/** 商談の一つの版。直すときも、担当と関係者を必ず送る。書き忘れて前の担当と関係者を消すことを防ぐ。 */
export const opportunityInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z.string().trim().min(1).max(200),
  customer_id: z.uuid().lowercase().nullable(),
  /** 今いる段階。 */
  stage_id: z.uuid().lowercase(),
  /** 総額のうち、既に決まった円の額。進行中のみ。省略時は引き継ぎ、null で解除する。 */
  partial_won_yen: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  /** 進行中の商談では受注か失注になる見込みの日、終わった商談ではその日。 */
  close_on: z.iso.date().nullable(),
  /** 見込みの金額。円の整数。未定なら null。営業目標の見込みは、この額に段階の確度を掛けて数える。 */
  amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable().default(null),
  /** 担当の従業員。決まっていなければ null。 */
  owner_employee_id: workforceId.nullable(),
  /** 担当の部署（組織の単位）。決まっていなければ null。 */
  organization_unit_id: workforceId.nullable(),
  /** 商談に関わる社外の人物と、この商談での役割。先頭が主な相手で、いなければ空にする。 */
  stakeholders: z
    .array(
      z.strictObject({
        person_id: z.uuid().lowercase(),
        role: z.string().trim().min(1).max(200).nullable(),
      }),
    )
    .refine(OpportunityChangeValue.hasDistinctPeople, "duplicate stakeholder"),
  /** 元になったリード。省いた版は前の版のものを引き継ぎ、null で外す。 */
  lead_id: z.uuid().lowercase().nullable().optional(),
  /** きっかけになったキャンペーン。省いた版は前の版のものを引き継ぎ、null で外す。 */
  campaign_id: z.uuid().lowercase().nullable().optional(),
  /** 商談が始まった日。省いた版は前の版のものを引き継ぎ、null で外す。 */
  opened_on: z.iso.date().nullable().optional(),
  /** 商談の説明。省いた版は前の版のものを引き継ぎ、null で外す。 */
  description: z.string().trim().min(1).nullable().optional(),
  /** `cancelled` は、間違えて作ったなどの理由で取り消した商談。省いた版は前の版の状態のままにする。 */
  status: z.enum(["active", "cancelled"]).optional(),
  /** 失注の理由。失注の段階のときだけ書ける。 */
  loss_reason: z.string().trim().min(1).optional(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
})
