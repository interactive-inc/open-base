import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareDevelopmentActor } from "@/api/http/prepare-development-actor"
import { deleteDevelopment } from "@open-base/core/talent/development/application/delete-development"
import { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareDevelopmentActor(c, "development:write")
    const { development: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteDevelopment(new DevelopmentRepository(actor, actor.employeeId), {
      id,
      expected_revision,
    })
    if (result === "development_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
