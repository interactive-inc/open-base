import { appKeySchema } from "@/api/http/app/app-key.schema"
import { applicationIdSchema } from "@/api/http/app/application-id.schema"
import { recordIdSchema } from "@/api/http/app/record-id.schema"
import { z } from "zod"

const limit = z.int().min(1).max(50).default(20)
/** アプリの一覧、定義の比較、記録の履歴の照会。 */
export const inspectInputSchema = z.discriminatedUnion("view", [
  z.strictObject({
    view: z.literal("catalog"),
    after: applicationIdSchema.optional(),
    limit,
  }),
  z.strictObject({
    view: z.literal("definition"),
    appId: applicationIdSchema,
    version: z.int().positive().optional(),
  }),
  z.strictObject({
    view: z.literal("history"),
    appId: applicationIdSchema,
    collectionId: appKeySchema,
    recordId: recordIdSchema,
    before: z.int().positive().optional(),
    limit,
  }),
])
