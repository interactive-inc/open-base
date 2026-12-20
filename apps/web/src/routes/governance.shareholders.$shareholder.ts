import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareShareholderActor } from "@/api/http/prepare-shareholder-actor"
import { readShareholder } from "@open-base/core/governance/shareholder/application/read-shareholder"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ shareholder: z.uuid().lowercase() })

// @authorization permission - 在籍と株主名簿の参照権限を検査し、記載が無ければ404を返し、記載のすべての版、結び付けの版、今の持株を返し、個人の株主の記載と結び付けは個人の株主の情報の参照権限を持つ人にだけ返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareShareholderActor(c, "shareholder:read")
  const { shareholder: id } = c.req.valid("param")
  const result = await readShareholder(
    {
      shareholders: new ShareholderRepository(actor),
      links: new ShareholderLinkRepository(actor),
      movements: new ShareholderMovementRepository(actor),
    },
    id,
    actor.personal,
  )
  if (!result) throw new HTTPException(404, { message: "shareholder_not_found" })
  return c.json(result)
})
