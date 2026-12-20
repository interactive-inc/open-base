import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor } from "@/api/http/prepare-resolution-actor"
import { readWrittenResolution } from "@open-base/core/governance/resolution/application/read-written-resolution"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ writtenResolution: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照権限を検査し、提案が無ければ404を返し、提案のすべての版と意思表示と、決議になったか、同意を待つ対象者、異議を述べた監査役、決議の日時と同意の書面を備え置く最後の日を返して、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareResolutionActor(c, "resolution:read")
  const { writtenResolution: id } = c.req.valid("param")
  const result = await readWrittenResolution(
    {
      proposals: new WrittenResolutionRepository(actor),
      consents: new WrittenConsentRepository(actor),
    },
    id,
    actor.dateOf,
  )
  if (!result) throw new HTTPException(404, { message: "resolution_written_not_found" })
  return c.json(result)
})
