import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteDevelopment } from "@open-base/core/talent/development/application/delete-development"
import { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"

const params = z.strictObject({ development: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と育成台帳の変更権限を検査し、本人の記録だけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("development:write", "development:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { development: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const developmentRepository = new DevelopmentRepository(context)
    const deleteDevelopment = new DeleteDevelopment(context, {
      developmentRepository,
    })
    const result = await deleteDevelopment.execute({
      id,
      expected_revision,
    })
    if (result === "development_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
