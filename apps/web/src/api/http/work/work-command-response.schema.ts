import { workItemSchema } from "@/api/http/work/work-item.schema"
import { z } from "zod"

/** 作業を変えた結果。再送で保存済みの版を返したときは replayed を真にする。 */
export const workCommandResponseSchema = z.strictObject({
  workItem: workItemSchema,
  replayed: z.boolean(),
})
