import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WrittenConsentValue } from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordWrittenConsent } from "@open-base/core/governance/resolution/application/record-written-consent"
import { WrittenResolutionRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-resolution.repository"
import { WrittenConsentRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/written-consent.repository"

const params = z.strictObject({ writtenResolution: z.uuid().lowercase() })

// @authorization permission - 在籍と株主総会と取締役会の参照と決議の記録の権限を検査し、人の本人だけが、提案中の提案の最新の版に対象者の同意か監査役の異議を届いた日時とともに一人に一つ記録し、決議になった提案と異議の述べられた提案には記録しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", WrittenConsentValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.written_resolution_id !== c.req.valid("param").writtenResolution) {
      throw new HTTPException(400, { message: "written_resolution_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("resolution:decide", "resolution:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const consentsRepository = new WrittenConsentRepository(context)
    const proposalsRepository = new WrittenResolutionRepository(context)
    const recordWrittenConsent = new RecordWrittenConsent(context, {
      consentsRepository,
      proposalsRepository,
      now: actor.now,
      dateOf: (instant: string) => c.var.businessDateOf(new Date(instant).toISOString()),
      decidedByHuman: c.var.resolveOperationPrincipal() === "human",
    })
    const result = await recordWrittenConsent.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
