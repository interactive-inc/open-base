import { activityReferenceSchema } from "@/api/http/commerce/activity-reference.schema"
import { z } from "zod"

/** 問い合わせの文字列で受け取る、活動が指す記録。`種類:ID` の形で書く。 */
export const activityReferenceQuerySchema = z
  .string()
  .transform((value) => {
    const matched = /^([a-z]+):(.+)$/.exec(value)
    return { type: matched?.[1], id: matched?.[2] }
  })
  .pipe(activityReferenceSchema)
