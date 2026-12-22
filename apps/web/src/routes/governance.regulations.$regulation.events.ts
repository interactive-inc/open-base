import { RegulationRenewalAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-renewal.adapter"
import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { regulationEventCommandSchema } from "@open-base/core/governance/regulation/interface/regulation-event.schema"
import { RecordRegulationEvent } from "@open-base/core/governance/regulation/application/record-regulation-event"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"

const params = z.strictObject({ regulation: z.uuid().lowercase() })
const NOT_FOUND = new Set([
  "regulation_not_found",
  "regulation_revision_not_found",
  "regulation_event_not_found",
])

// @authorization permission - 在籍と規程の参照権限を検査し、規程の周知、届出、意見の聴取、知らせた記録と取消を返し、読んだ規程を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("regulation:read")
  c.var.businessDateOf(actor.now.toISOString())

  const context = withRevisionAccess(c, actor)
  const { regulation: id } = c.req.valid("param")
  const regulationRepository = new RegulationRepository(context)
  const { head } = await regulationRepository.find(id, null)
  if (!head) throw new HTTPException(404, { message: "regulation_not_found" })
  const regulationEventRepository = new RegulationEventRepository(context)
  const data = await regulationEventRepository.list(id)
  await actor.disclose("regulation_event", [{ id, revision: head.expected_revision + 1 }])
  return c.json({ data })
})

// @authorization permission - 在籍と規程の参照と変更の権限を検査し、確定の版の周知と届出、意見の聴取、誤った記録の取消を記録し、更新の担当者に知らせる記録は担当者の在籍とアカウントを確かめてSystemの通知と同じバッチで足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", regulationEventCommandSchema),
  async (c) => {
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("regulation:write", "regulation:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const { regulation: id } = c.req.valid("param")
    const regulationsRepository = new RegulationRepository(context)
    const eventsRepository = new RegulationEventRepository(context)
    const renewalAdapter = new RegulationRenewalAdapter(context)
    const recordRegulationEvent = new RecordRegulationEvent(context, {
      regulationsRepository,
      eventsRepository,
      renewalAdapter,
      today,
      now: actor.now,
    })
    const result = await recordRegulationEvent.execute({
      regulationId: id,
      ...c.req.valid("json"),
      key: key.data,
    })
    if (
      result === "regulation_notification_unavailable" ||
      result === "employee_directory_unavailable"
    )
      throw new HTTPException(503, { message: result })
    if (typeof result === "string")
      throw new HTTPException(NOT_FOUND.has(result) ? 404 : 409, { message: result })
    return c.json(result)
  },
)
