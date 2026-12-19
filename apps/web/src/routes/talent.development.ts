import { saveDevelopment } from "@open-base/core/talent/development/application/save-development"
import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareDevelopmentActor } from "@/api/http/prepare-development-actor"
import { developmentCommandSchema } from "@open-base/core/talent/development/domain/development-command"
import { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と育成台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareDevelopmentActor(c, "development:read")
    const repository = new DevelopmentRepository(actor, actor.employeeId)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と育成台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", developmentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareDevelopmentActor(c, "development:write")
    const repository = new DevelopmentRepository(actor, actor.employeeId)
    const result = await saveDevelopment(
      repository,
      command,
      key.data,
      actor.employeeId,
      actor.today,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
