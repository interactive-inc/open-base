import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadWrittenResolution } from "@open-base/core/governance/resolution/interface/queries/read-written-resolution"

const params = z.strictObject({ writtenResolution: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、提案が無ければ404を返し、提案のすべての版と意思表示と、決議になったか、同意を待つ対象者、異議を述べた監査役、決議の日時と同意の書面を備え置く最後の日を返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("resolution:read")
  c.var.businessDateOf(actor.now.toISOString())

  const context = withRevisionAccess(c, actor)
  const { writtenResolution: id } = c.req.valid("param")
  const readWrittenResolution = new ReadWrittenResolution(context)
  const result = await readWrittenResolution.execute({
    id,
    dateOf: (instant: string) => c.var.businessDateOf(new Date(instant).toISOString()),
  })
  if (!result) {
    throw new HTTPException(404, { message: "resolution_written_not_found" })
  }
  return c.json(result)
})
