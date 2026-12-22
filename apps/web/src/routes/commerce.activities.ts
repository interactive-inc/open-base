import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordActivity } from "@open-base/core/commerce/activity/application/record-activity"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { CommerceReferences } from "@/api/http/commerce/commerce-references"
import { activityFields } from "@open-base/core/commerce/activity/lib/activity-fields"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と営業活動台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("activity:read", "opportunity:read")
    const context = withRevisionAccess(c, actor)
    const repository = new ActivityRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と営業活動台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", z.strictObject(activityFields)),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "activity:write",
      "activity:read",
      "opportunity:read",
    )
    const references = new CommerceReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const repository = new ActivityRepository(context)
    const recordActivity = new RecordActivity(context, {
      activityRepository: repository,
      prepareReference: references.requireOpportunity,
    })
    const result = await recordActivity.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
