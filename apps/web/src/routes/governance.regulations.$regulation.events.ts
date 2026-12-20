import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareRegulationActor } from "@/api/http/prepare-regulation-actor"
import { regulationEventCommandSchema } from "@open-base/core/governance/regulation/domain/regulation-event"
import { recordRegulationEvent } from "@open-base/core/governance/regulation/application/record-regulation-event"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ regulation: z.uuid().lowercase() })
const NOT_FOUND = new Set([
  "regulation_not_found",
  "regulation_revision_not_found",
  "regulation_event_not_found",
])

// @authorization permission - 在籍と規程の参照権限を検査し、規程の周知、届出、意見の聴取、知らせた記録と取消を返し、読んだ規程を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareRegulationActor(c, "regulation:read")
  const { regulation: id } = c.req.valid("param")
  const { head } = await new RegulationRepository(actor).find(id, null)
  if (!head) throw new HTTPException(404, { message: "regulation_not_found" })
  const data = await new RegulationEventRepository(actor).list(id)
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
    const actor = await prepareRegulationActor(c, "regulation:write")
    const { regulation: id } = c.req.valid("param")
    const result = await recordRegulationEvent(
      {
        regulations: new RegulationRepository(actor),
        events: new RegulationEventRepository(actor),
      },
      id,
      c.req.valid("json"),
      key.data,
      actor.event,
    )
    if (typeof result === "string")
      throw new HTTPException(NOT_FOUND.has(result) ? 404 : 409, { message: result })
    return c.json(result)
  },
)
