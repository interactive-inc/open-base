import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadActivityCounts } from "@open-base/core/commerce/activity/interface/queries/read-activity-counts"

const querySchema = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  owner_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .optional(),
})

// @authorization permission - 在籍と活動の参照権限を検査し、担当ごとの活動の件数だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("activity:read")
    const context = withRevisionAccess(c, actor)
    const data = await new ReadActivityCounts(context).execute(c.req.valid("query"))
    return c.json({ data })
  },
)
