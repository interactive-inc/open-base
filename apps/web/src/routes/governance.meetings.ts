import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ResolutionOfficerAdapter } from "@open-base/core/governance/resolution/infrastructure/adapters/resolution-officer.adapter"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadShareholderRevisionsOn } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder-revisions-on"
import { meetingInputSchema } from "@/api/http/governance/meeting-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordMeeting } from "@open-base/core/governance/resolution/application/record-meeting"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"

/** 会議体。株主総会（shareholders）、取締役会（board）、監査役会（audit_board）。 */
const meetingBodySchema = z.enum(["shareholders", "board", "audit_board"])

/** 会議の状態。予定、開催した、取りやめた。取りやめた会議には版を足さない。 */
const meetingStatusSchema = z.enum(["scheduled", "held", "cancelled"])

const querySchema = z.strictObject({
  body: meetingBodySchema.optional(),
  status: meetingStatusSchema.optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、会議の最新の版を会議体と状態で絞って、固定した出席者の版とともに返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const meetingRepository = new MeetingRepository(context)
    const data = await meetingRepository.list({ ...query, history: false })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、会議の版を会議体を変えずに足し、出席する取締役、監査役、会計参与はCompanyの役員等の任期を区分を確かめて、同じ人物を一度だけ、株主は株主名簿の機能と参照の権限を確かめて記載を、会議の日の版で固定する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", meetingInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("resolution:write", "resolution:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const shareholderIds = command.attendees.flatMap((it) =>
      it.kind === "shareholder" ? [it.shareholder_id] : [],
    )
    if (shareholderIds.length > 0) {
      requireReadableFeature(c, actor, {
        key: "shareholder",
        message: "shareholder_reference_forbidden",
      })
    }

    const context = withRevisionAccess(c, actor)
    const shareholderRevisions = await new ReadShareholderRevisionsOn(context).execute({
      ids: shareholderIds,
      on: command.held_on,
    })
    const officerAdapter = new ResolutionOfficerAdapter(context)
    const meetingsRepository = new MeetingRepository(context)
    const recordMeeting = new RecordMeeting(context, {
      meetingsRepository,
      officerAdapter,
    })
    const result = await recordMeeting.execute({
      ...command,
      key: key.data,
      today,
      shareholderRevisions,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
