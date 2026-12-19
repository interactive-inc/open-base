import { saveActivity } from "@open-base/core/commerce/activity/application/save-activity"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareCommerceActor } from "@/api/http/prepare-commerce-actor"
import { activityCommandSchema } from "@open-base/core/commerce/activity/domain/activity-command"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と営業活動台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareCommerceActor(c, "activity:read")
    const repository = new ActivityRepository(actor)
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
  zValidator("json", activityCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareCommerceActor(c, "activity:write")
    const repository = new ActivityRepository(actor)
    const result = await saveActivity(repository, command, key.data, actor.requireOpportunity)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
