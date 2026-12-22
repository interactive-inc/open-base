import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ReadShareholder } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder"

const params = z.strictObject({ shareholder: z.uuid().lowercase() })

// @authorization permission - 在籍と株主名簿の参照権限を検査し、記載が無ければ404を返し、記載のすべての版、結び付けの版、今の持株を返し、個人の株主の記載と結び付けは個人の株主の情報の参照権限を持つ人にだけ返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("shareholder:read")
  c.var.businessDateOf(actor.now.toISOString())

  const context = withRevisionAccess(c, actor)
  const { shareholder: id } = c.req.valid("param")
  const readShareholder = new ReadShareholder(context)
  const result = await readShareholder.execute({
    id,
    personal: actor.permissionKeys.has("shareholder:personal:read"),
  })
  if (!result) {
    throw new HTTPException(404, { message: "shareholder_not_found" })
  }
  return c.json(result)
})
