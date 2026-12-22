import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { RecordRecognition } from "@open-base/core/talent/recognition/application/record-recognition"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecognitionChangeValue } from "@open-base/core/talent/recognition/domain/values/recognition-change.value"
import { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と称賛台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("recognition:read")
    const context = withRevisionAccess(c, actor)
    const repository = new RecognitionRepository(context)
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
  zValidator("json", RecognitionChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("recognition:write")
    const context = withRevisionAccess(c, actor)
    const repository = new RecognitionRepository(context)
    const recordRecognition = new RecordRecognition(context, {
      recognitionRepository: repository,
    })
    const result = await recordRecognition.execute({
      ...command,
      key: key.data,
      sender: actor.employeeId,
      now: actor.now,
      isRecipientActive: await c.var.employees.active([command.recipient_id]),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
