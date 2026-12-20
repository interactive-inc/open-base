import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRegulationActor } from "@/api/http/prepare-regulation-actor"
import { regulationAcknowledgmentCommandSchema } from "@open-base/core/governance/regulation/domain/regulation-command"
import { acknowledgeRegulation } from "@open-base/core/governance/regulation/application/acknowledge-regulation"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ regulation: z.uuid().lowercase() })

// @authorization permission - 在籍と規程の参照権限を検査し、規程のすべての版について従業員ごとの確認の日時を返し、読んだ規程を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareRegulationActor(c, "regulation:read")
  const { regulation: id } = c.req.valid("param")
  const { head } = await new RegulationRepository(actor).find(id, null)
  if (!head) throw new HTTPException(404, { message: "regulation_not_found" })
  const data = await new RegulationAcknowledgmentRepository(actor).list(id)
  await actor.disclose("regulation_acknowledgment", [{ id, revision: head.expected_revision + 1 }])
  return c.json({ data })
})

// @authorization permission - 在籍と規程の確認の権限を検査し、周知を記録した確定の版を自分が確認したことだけを記録し、確定していないか周知の無い版は規程の有無も返さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", regulationAcknowledgmentCommandSchema),
  async (c) => {
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareRegulationActor(c, "regulation:acknowledge")
    const { regulation: id } = c.req.valid("param")
    const result = await acknowledgeRegulation(
      {
        regulations: new RegulationRepository(actor),
        events: new RegulationEventRepository(actor),
        acknowledgments: new RegulationAcknowledgmentRepository(actor),
      },
      id,
      c.req.valid("json"),
      key.data,
      actor.employeeId,
    )
    if (result === "regulation_not_found") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
