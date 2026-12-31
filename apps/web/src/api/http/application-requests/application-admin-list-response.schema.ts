import { zEmployeeId } from "@/api/http/company/employee-id.schema"
import { z } from "zod"

/** 全社申請一覧（GET /application-requests/admin）の 1 件。申請者のアカウントに対応する従業員が居なければ applicant_id は null。 */
const zAppApplicationAdminItem = z.object({
  id: z.number(),
  payload: z.unknown().optional(),
  template_code: z.string(),
  template_name: z.string(),
  template_category: z.string(),
  applicant_id: zEmployeeId.nullable(),
  applicant_name: z.string(),
  applicant_dept_name: z.string().nullable(),
  current_step: z.string().nullable(),
  status: z.enum(["pending", "approved", "rejected"]),
  created_at: z.string(),
})

/** 全社申請一覧（GET /application-requests/admin）のレスポンス。 */
export const zAppApplicationAdminList = z.object({
  data: z.array(zAppApplicationAdminItem),
  total: z.number(),
})
