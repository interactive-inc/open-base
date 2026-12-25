import { z } from "zod"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"

const id = z.uuid().lowercase()

/** 取引前の確認の一つの版。結果の項目は、確認した（completed）版だけに入れ、ほかの版では null で渡す。 */
export const screeningInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 相手の社外の組織か人物。 */
    subject: z.strictObject({ type: z.enum(["organization", "person"]), id }),
    status: z.enum(["requested", "completed", "cancelled"]),
    /** 懸念が見つからなかった（clear）か、見つかった（concern）か。 */
    result: z.enum(["clear", "concern"]).nullable(),
    checked_on: z.iso.date().nullable(),
    /** 結果が有効な最後の日。決めていなければ null。 */
    valid_until: z.iso.date().nullable(),
    /** 確かめた方法。 */
    method: z.string().trim().min(1).max(200).nullable(),
    note: z.string().trim().min(1).nullable(),
    /** この版を足した理由。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(ScreeningChangeValue.isConsistent, "inconsistent screening")
