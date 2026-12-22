import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordMeetingResolution } from "@open-base/core/governance/resolution/application/record-meeting-resolution"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"

const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照と決議の記録の権限を検査し、人の本人だけが、開催した会議の最新の版にある議題に結果を記録し、議事録が確定している間は記録せず、決議が有効かは判定しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", MeetingResolutionValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.meeting_id !== c.req.valid("param").meeting) {
      throw new HTTPException(400, { message: "meeting_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("resolution:decide", "resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const meetingsRepository = new MeetingRepository(context)
    const resolutionsRepository = new MeetingResolutionRepository(context)
    const minutesRepository = new MinutesRepository(context)
    const recordMeetingResolution = new RecordMeetingResolution(context, {
      meetingsRepository,
      resolutionsRepository,
      minutesRepository,
    })
    const result = await recordMeetingResolution.execute({
      ...command,
      key: key.data,
      decidedByHuman: c.var.resolveOperationPrincipal() === "human",
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
