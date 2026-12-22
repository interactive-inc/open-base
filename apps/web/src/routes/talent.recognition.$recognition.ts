import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteRecognition } from "@open-base/core/talent/recognition/application/delete-recognition"
import { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"

const params = z.strictObject({ recognition: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と称賛台帳の変更権限を検査し、送った人の称賛だけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("recognition:write")
    const context = withRevisionAccess(c, actor)
    const { recognition: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const recognitionRepository = new RecognitionRepository(context)
    const deleteRecognition = new DeleteRecognition(context, {
      recognitionRepository,
    })
    const result = await deleteRecognition.execute({
      id,
      expected_revision,
    })
    if (result === "recognition_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
