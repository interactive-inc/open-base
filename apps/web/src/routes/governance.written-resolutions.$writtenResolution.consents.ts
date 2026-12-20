import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareResolutionActor, resolutionFailure } from "@/api/http/prepare-resolution-actor"
import { writtenConsentCommandSchema } from "@open-base/core/governance/resolution/domain/resolution-command"
import { recordWrittenConsent } from "@open-base/core/governance/resolution/application/record-written-consent"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ writtenResolution: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照と決議の記録の権限を検査し、人の本人だけが、提案中の提案の最新の版に対象者の同意か監査役の異議を届いた日時とともに一人に一つ記録し、決議になった提案と異議の述べられた提案には記録しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", writtenConsentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.written_resolution_id !== c.req.valid("param").writtenResolution)
      throw new HTTPException(400, { message: "written_resolution_mismatch" })
    const actor = await prepareResolutionActor(c, "resolution:decide")
    const result = await recordWrittenConsent(
      {
        consents: new WrittenConsentRepository(actor),
        proposals: new WrittenResolutionRepository(actor),
      },
      command,
      key.data,
      { now: actor.now, dateOf: actor.dateOf, decidedByHuman: actor.human },
    )
    if (typeof result === "string") resolutionFailure(result)
    return c.json(result)
  },
)
