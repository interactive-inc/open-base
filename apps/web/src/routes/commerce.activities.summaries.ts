import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { activityReferenceQuerySchema } from "@/api/http/commerce/activity-reference-query"
import { ReadActivitySummaries } from "@open-base/core/commerce/activity/interface/queries/read-activity-summaries"

const querySchema = z.strictObject({
  /** 繰り返すと、記録ごとに返す。一覧の一頁と同じ件数まで受け付け、一回の集計の長さを抑える。 */
  reference: z
    .union([z.string().transform((value) => [value]), z.array(z.string())])
    .pipe(z.array(activityReferenceQuerySchema).min(1).max(100)),
  /** この日以後の活動だけを数える。 */
  from: z.iso.date().optional(),
})

// @authorization permission - 在籍と活動の参照権限を検査し、渡された記録ごとの活動の件数と日だけを返す。記録があるかは答えない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("activity:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const data = await new ReadActivitySummaries(context).execute({
      references: query.reference,
      from: query.from,
    })
    return c.json({ data })
  },
)
