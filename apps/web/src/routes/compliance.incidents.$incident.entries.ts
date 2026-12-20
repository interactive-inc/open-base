import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { incidentFailure, prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import { incidentEntryCommandSchema } from "@open-base/core/compliance/incident/domain/incident-command"
import { appendIncidentEntry } from "@open-base/core/compliance/incident/application/append-incident-entry"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentEntryRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-entry.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ incident: z.uuid().lowercase() })
const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と事故の参照権限を検査し、事故が無ければ404を返し、訂正された記録も残した経過を返して、読んだ識別子だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareIncidentActor(c, "incident:read")
    const { incident } = c.req.valid("param")
    const query = c.req.valid("query")
    if (!(await new IncidentRepository(actor).readState(incident)))
      throw new HTTPException(404, { message: "incident_not_found" })
    const data = await new IncidentEntryRepository(actor).list(incident, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と事故の参照と変更の権限を検査し、対応中の事故にだけ経過を追記し、訂正は同じ種類の記録を一度だけ指して元の記録を残し、読んだ事故の版を同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", incidentEntryCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.incident_id !== c.req.valid("param").incident)
      throw new HTTPException(400, { message: "incident_mismatch" })
    const actor = await prepareIncidentActor(c, "incident:write")
    const result = await appendIncidentEntry(
      {
        incidents: new IncidentRepository(actor),
        entries: new IncidentEntryRepository(actor),
      },
      command,
      key.data,
      actor.now,
    )
    if (typeof result === "string") incidentFailure(result)
    return c.json(result)
  },
)
