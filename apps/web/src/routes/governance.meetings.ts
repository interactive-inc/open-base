import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import {
  MEETING_BODIES,
  MEETING_STATUSES,
  meetingCommandSchema,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import { saveMeeting } from "@open-base/core/governance/resolution/application/save-meeting"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  body: z.enum(MEETING_BODIES).optional(),
  status: z.enum(MEETING_STATUSES).optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、会議の最新の版を会議体と状態で絞って、固定した出席者の版とともに返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareResolutionActor(c, "resolution:read")
    const query = c.req.valid("query")
    const data = await new MeetingRepository(actor).list({ ...query, history: false })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、会議の版を会議体を変えずに足し、出席する取締役、監査役、会計参与はCompanyの役員等の任期を区分を確かめて、同じ人物を一度だけ、株主は株主名簿の機能と参照の権限を確かめて記載を、会議の日の版で固定し、固定した記載の版を保存と同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", meetingCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareResolutionActor(c, "resolution:write")
    const result = await saveMeeting(
      { meetings: new MeetingRepository(actor) },
      command,
      key.data,
      { today: actor.today, freeze: actor.freeze },
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
