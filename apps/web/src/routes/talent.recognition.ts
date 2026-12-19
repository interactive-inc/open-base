import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { saveRecognition } from "@open-base/core/talent/recognition/application/save-recognition"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { recognitionCommandSchema } from "@open-base/core/talent/recognition/domain/recognition-command"
import { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と称賛台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareEmployedActor(c, "recognition:read")
    const repository = new RecognitionRepository(actor, actor.employeeId)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と称賛台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", recognitionCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareEmployedActor(c, "recognition:write")
    const repository = new RecognitionRepository(actor, actor.employeeId)
    const result = await saveRecognition(
      repository,
      command,
      key.data,
      actor.employeeId,
      actor.now,
      async (id) => {
        const recipient = await openCompanyEmployeeDirectory(c).findById(
          restoreWorkforceId("employee", id),
        )
        if (recipient instanceof Error)
          throw new HTTPException(503, { message: "employee_directory_unavailable" })
        return recipient?.employment?.status === "ACTIVE"
      },
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
