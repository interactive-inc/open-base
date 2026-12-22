import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteMeeting } from "@open-base/core/talent/meeting/application/delete-meeting"
import { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"

const params = z.strictObject({ meeting: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と面談台帳の変更権限を検査し、作成した人の面談だけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("meeting:write", "meeting:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { meeting: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const meetingRepository = new MeetingRepository(context)
    const deleteMeeting = new DeleteMeeting(context, {
      meetingRepository,
    })
    const result = await deleteMeeting.execute({
      id,
      expected_revision,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
