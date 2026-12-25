import { z } from "zod"

/** 活動が指す記録。相手（人物、組織）、用件（商談、契約）、同席した社員のどれか。 */
export const activityReferenceSchema = z.strictObject({
  type: z.enum(["person", "organization", "opportunity", "contract", "employee"]),
  id: z.uuid().lowercase(),
})
