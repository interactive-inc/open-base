import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { deleteRecognition } from "@open-base/core/talent/recognition/application/delete-recognition"
import { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareEmployedActor(c, "recognition:write")
    const { recognition: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteRecognition(new RecognitionRepository(actor, actor.employeeId), {
      id,
      expected_revision,
    })
    if (result === "recognition_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
