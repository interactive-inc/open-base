import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadMeeting } from "@open-base/core/governance/resolution/interface/queries/read-meeting"

const params = z.strictObject({ meeting: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、会議が無ければ404を返し、会議のすべての版、議題ごとの決議の版、議事録の版、署名の記録、議事録を備え置く最後の日、署名のまだ無い取締役と監査役を返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("resolution:read")
  c.var.businessDateOf(actor.now.toISOString())

  const context = withRevisionAccess(c, actor)
  const { meeting: id } = c.req.valid("param")
  const readMeeting = new ReadMeeting(context)
  const result = await readMeeting.execute({ id })
  if (!result) {
    throw new HTTPException(404, { message: "resolution_meeting_not_found" })
  }
  return c.json(result)
})
