import { z } from "zod"

/** 活動が指す記録。相手（人物、組織、リード）、用件（商談、契約、キャンペーン）、同席した従業員のどれか。 */
export const activityReferenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.enum(["person", "organization", "lead", "opportunity", "contract", "campaign"]),
    id: z.uuid().lowercase(),
  }),
  z.strictObject({ type: z.literal("employee"), id: z.string().regex(/^\S{1,128}$/) }),
])
