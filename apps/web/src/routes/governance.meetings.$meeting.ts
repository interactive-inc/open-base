import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor } from "@/api/http/prepare-resolution-actor"
import { readMeeting } from "@open-base/core/governance/resolution/application/read-meeting"
import { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { MeetingResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting-resolution.repository"
import { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、会議が無ければ404を返し、会議のすべての版、議題ごとの決議の版、議事録の版、署名の記録、議事録を備え置く最後の日、署名のまだ無い取締役と監査役を返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareResolutionActor(c, "resolution:read")
  const { meeting: id } = c.req.valid("param")
  const result = await readMeeting(
    {
      meetings: new MeetingRepository(actor),
      resolutions: new MeetingResolutionRepository(actor),
      minutes: new MinutesRepository(actor),
      signatures: new MinutesSignatureRepository(actor),
    },
    id,
  )
  if (!result) throw new HTTPException(404, { message: "resolution_meeting_not_found" })
  return c.json(result)
})
