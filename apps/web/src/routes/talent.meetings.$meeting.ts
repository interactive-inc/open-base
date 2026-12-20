import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareDevelopmentActor } from "@/api/http/prepare-development-actor"
import { deleteMeeting } from "@open-base/core/talent/meeting/application/delete-meeting"
import { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ meeting: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と面談台帳の変更権限を検査し、作成した人の面談だけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareDevelopmentActor(c, "meeting:write")
    const { meeting: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const result = await deleteMeeting(new MeetingRepository(actor, actor.employeeId), {
      id,
      expected_revision,
    })
    if (result === "meeting_unavailable") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
