import { z } from "zod"

/** 名簿の一人を直す依頼。全ての項目を送る。足すのは `additions` で行うので、読んだ番号は必ず1以上になる。 */
export const campaignMemberInputSchema = z.strictObject({
  campaign_id: z.uuid().lowercase(),
  type: z.enum(["lead", "person"]),
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(1).max(2147483646),
  status: z.enum(["pending", "working", "done"]),
  responded_on: z.iso.date().nullable(),
  assignee_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .nullable(),
})
