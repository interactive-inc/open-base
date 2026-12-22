import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteActivity } from "@open-base/core/commerce/activity/application/delete-activity"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

const params = z.strictObject({ activity: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と営業活動台帳の変更権限を検査し、読んだ最新の版で活動を全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "activity:write",
      "activity:read",
      "opportunity:read",
    )
    const context = withRevisionAccess(c, actor)
    const activityRepository = new ActivityRepository(context)
    const deleteActivity = new DeleteActivity(context, {
      activityRepository,
    })
    const result = await deleteActivity.execute({
      id: c.req.valid("param").activity,
      ...c.req.valid("query"),
    })
    if (typeof result === "string")
      throw new HTTPException(/_(not_found|unavailable)$/.test(result) ? 404 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
