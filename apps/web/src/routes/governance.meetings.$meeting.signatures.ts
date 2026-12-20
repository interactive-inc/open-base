import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import { minutesSignatureCommandSchema } from "@open-base/core/governance/resolution/domain/resolution-command"
import { recordMinutesSignature } from "@open-base/core/governance/resolution/application/record-minutes-signature"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照と記録の権限を検査し、議事録の最新の下書きの版に、その版が指す会議に出席した取締役か監査役の署名と外で検証した結果を議事録の形に合う方法で記録し、署名も検証もしない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", minutesSignatureCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.meeting_id !== c.req.valid("param").meeting)
      throw new HTTPException(400, { message: "meeting_mismatch" })
    const actor = await prepareResolutionActor(c, "resolution:write")
    const result = await recordMinutesSignature(
      {
        signatures: new MinutesSignatureRepository(actor),
        minutes: new MinutesRepository(actor),
        meetings: new MeetingRepository(actor),
      },
      command,
      key.data,
      { now: actor.now },
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
