import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { regulationAcknowledgmentCommandSchema } from "@/api/http/governance/regulation-acknowledgment.schema"
import { AcknowledgeRegulation } from "@open-base/core/governance/regulation/application/acknowledge-regulation"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import { RegulationAcknowledgmentRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-acknowledgment.repository"

const params = z.strictObject({ regulation: z.uuid().lowercase() })

// @authorization permission - 在籍と規程の参照権限を検査し、規程のすべての版について従業員ごとの確認の日時を返し、読んだ規程を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("regulation:read")
  c.var.businessDateOf(actor.now.toISOString())

  const context = withRevisionAccess(c, actor)
  const { regulation: id } = c.req.valid("param")
  const regulationRepository = new RegulationRepository(context)
  const { head } = await regulationRepository.find(id, null)
  if (!head) {
    throw new HTTPException(404, { message: "regulation_not_found" })
  }
  const regulationAcknowledgmentRepository = new RegulationAcknowledgmentRepository(context)
  const data = await regulationAcknowledgmentRepository.list(id)
  await actor.disclose("regulation_acknowledgment", [{ id, revision: head.expected_revision + 1 }])
  return c.json({ data })
})

// @authorization permission - 在籍と規程の確認の権限を検査し、周知を記録した確定の版を自分が確認したことだけを記録し、確定していないか周知の無い版は規程の有無も返さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", regulationAcknowledgmentCommandSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("regulation:acknowledge")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { regulation: id } = c.req.valid("param")
    const regulationsRepository = new RegulationRepository(context)
    const eventsRepository = new RegulationEventRepository(context)
    const acknowledgmentsRepository = new RegulationAcknowledgmentRepository(context)
    const acknowledgeRegulation = new AcknowledgeRegulation(context, {
      regulationsRepository,
      eventsRepository,
      acknowledgmentsRepository,
    })
    const result = await acknowledgeRegulation.execute({
      regulationId: id,
      ...c.req.valid("json"),
      key: key.data,
      employeeId: actor.employeeId,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
