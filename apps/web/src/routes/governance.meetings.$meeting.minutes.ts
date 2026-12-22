import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordMinutes } from "@open-base/core/governance/resolution/application/record-minutes"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照の権限と、下書きは記録の権限、確定は決議の記録の権限を検査し、開催した会議の議事録の版を足し、確定は人の本人だけが下書きと同じ内容で議題のすべての決議と取締役会では出席した取締役と監査役の全員の検証の済んだ署名を確かめて記録し、確定した版の後は理由を付けた訂正の下書きだけを足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", MinutesChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.meeting_id !== c.req.valid("param").meeting) {
      throw new HTTPException(400, { message: "meeting_mismatch" })
    }
    const actor = await c.var.requireEmployedActor(
      command.status === "confirmed" ? "resolution:decide" : "resolution:write",
      "resolution:read",
    )
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const minutesRepository = new MinutesRepository(context)
    const meetingsRepository = new MeetingRepository(context)
    const resolutionsRepository = new MeetingResolutionRepository(context)
    const signaturesRepository = new MinutesSignatureRepository(context)
    const recordMinutes = new RecordMinutes(context, {
      minutesRepository,
      meetingsRepository,
      resolutionsRepository,
      signaturesRepository,
    })
    const result = await recordMinutes.execute({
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
