import { z } from "zod"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"

const id = z.uuid().lowercase()

/** 会社の従業員と組織の単位のIDの形。 */
const workforceId = z.string().regex(/^\S{1,128}$/)

/** 取引開始の依頼。相手の組織と人物は、先に一覧で探し、もうあれば選んで渡す。 */
export const leadConversionSchema = z
  .strictObject({
    /** 読んだリードの版。 */
    expected_revision: z.number().int().min(1).max(2147483646),
    /** 相手の組織。null なら、リードが指す組織を使い、それも無ければ会社名から新しく作る。 */
    organization_id: id.nullable(),
    /** 新しく作る組織の法人番号。今ある組織には書かないので、リードが組織を指しているか、会社名が無ければ断る。 */
    corporate_number: z
      .string()
      .refine(OrganizationChangeValue.isCorporateNumber, "invalid corporate number")
      .nullable()
      .default(null),
    /** 似た組織がどれも別の相手だと確かめたうえで、新しく作るときに真にする。 */
    allow_similar_organization: z.boolean().default(false),
    /** 相手の人物。null なら、リードが指す人物を使い、それも無ければ氏名から新しく作る。 */
    person_id: id.nullable(),
    /** 一緒に始める商談。取引先、関係者、リードは取引開始が入れる。作らなければ null。 */
    opportunity: z
      .strictObject({
        name: z.string().trim().min(1).max(200),
        stage_id: id,
        close_on: z.iso.date().nullable(),
        amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
        owner_employee_id: workforceId.nullable(),
        organization_unit_id: workforceId.nullable(),
        campaign_id: id.nullable(),
      })
      .nullable(),
  })
  .refine(
    (conversion) => conversion.organization_id === null || conversion.corporate_number === null,
    "send corporate_number only for a new organization",
  )
