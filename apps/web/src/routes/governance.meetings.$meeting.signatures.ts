import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { MinutesSignatureValue } from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordMinutesSignature } from "@open-base/core/governance/resolution/application/record-minutes-signature"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、議事録の最新の下書きの版に、その版が指す会議に出席した取締役か監査役の署名と外で検証した結果を議事録の形に合う方法で記録し、署名も検証もしない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", MinutesSignatureValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.meeting_id !== c.req.valid("param").meeting) {
      throw new HTTPException(400, { message: "meeting_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("resolution:write", "resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const signaturesRepository = new MinutesSignatureRepository(context)
    const minutesRepository = new MinutesRepository(context)
    const meetingsRepository = new MeetingRepository(context)
    const recordMinutesSignature = new RecordMinutesSignature(context, {
      signaturesRepository,
      minutesRepository,
      meetingsRepository,
    })
    const result = await recordMinutesSignature.execute({
      ...command,
      key: key.data,
      now: actor.now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
