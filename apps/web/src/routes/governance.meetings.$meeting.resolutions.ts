import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import { meetingResolutionCommandSchema } from "@open-base/core/governance/resolution/domain/resolution-command"
import { recordMeetingResolution } from "@open-base/core/governance/resolution/application/record-meeting-resolution"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照と決議の記録の権限を検査し、人の本人だけが、開催した会議の最新の版にある議題に結果を記録し、議事録が確定している間は記録せず、決議が有効かは判定しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", meetingResolutionCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.meeting_id !== c.req.valid("param").meeting)
      throw new HTTPException(400, { message: "meeting_mismatch" })
    const actor = await prepareResolutionActor(c, "resolution:decide")
    const result = await recordMeetingResolution(
      {
        meetings: new MeetingRepository(actor),
        resolutions: new MeetingResolutionRepository(actor),
        minutes: new MinutesRepository(actor),
      },
      command,
      key.data,
      { decidedByHuman: actor.human },
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
