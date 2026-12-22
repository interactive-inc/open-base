import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import { ReadEffectiveRegulations } from "@open-base/core/governance/regulation/interface/queries/read-effective-regulations"
import { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"

const querySchema = z.strictObject({
  on: z.iso.date().optional(),
  kind: RegulationChangeValue.regulationKindSchema.optional(),
})

// @authorization permission - 在籍と規程の確認の権限を検査し、指定の日に有効で周知を記録した版と自分の確認を返し、周知の無い版は規程の参照権限を持つ人にだけ識別子を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("regulation:acknowledge")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const on = query.on ?? today
    const readEffectiveRegulations = new ReadEffectiveRegulations(c)
    const result = await readEffectiveRegulations.execute({
      on,
      kind: query.kind,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    const manages = actor.permissionKeys.has("regulation:read")
    const withheld = manages ? result.withheld : []
    await actor.disclose(
      "regulation",
      [...result.effective, ...withheld].map((item) => ({
        id: item.regulation_id,
        revision: item.revision,
      })),
    )
    const regulationAcknowledgmentRepository = new RegulationAcknowledgmentRepository(context)
    const own = await regulationAcknowledgmentRepository.listOwn(
      actor.employeeId,
      result.effective.map((item) => item.regulation_id),
    )
    return c.json({
      on,
      data: result.effective.map((item) => ({
        ...item,
        acknowledged_at:
          own.find(
            (acknowledgment) =>
              acknowledgment.regulation_id === item.regulation_id &&
              acknowledgment.revision === item.revision,
          )?.acknowledged_at ?? null,
      })),
      withheld,
    })
  },
)
