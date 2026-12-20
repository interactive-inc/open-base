import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRegulationActor } from "@/api/http/prepare-regulation-actor"
import { regulationKindSchema } from "@open-base/core/governance/regulation/domain/regulation-command"
import { readEffectiveRegulations } from "@open-base/core/governance/regulation/interface/queries/read-effective-regulations"
import { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"

const factory = createFactory<HonoEnv>()

const querySchema = z.strictObject({
  on: z.iso.date().optional(),
  kind: regulationKindSchema.optional(),
})

// @authorization permission - 在籍と規程の確認の権限を検査し、指定の日に有効で周知を記録した版と自分の確認を返し、周知の無い版は規程の参照権限を持つ人にだけ識別子を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareRegulationActor(c, "regulation:acknowledge")
    const query = c.req.valid("query")
    const on = query.on ?? actor.today
    const result = await readEffectiveRegulations(actor.db, { on, kind: query.kind })
    if (typeof result === "string") throw new HTTPException(422, { message: result })
    const manages = actor.permissionKeys.has("regulation:read")
    const withheld = manages ? result.withheld : []
    await actor.disclose(
      "regulation",
      [...result.effective, ...withheld].map((item) => ({
        id: item.regulation_id,
        revision: item.revision,
      })),
    )
    const own = await new RegulationAcknowledgmentRepository(actor).listOwn(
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
