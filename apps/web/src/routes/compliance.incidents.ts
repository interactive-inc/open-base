import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { incidentFailure, prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import {
  INCIDENT_KINDS,
  INCIDENT_STATUSES,
  incidentCommandSchema,
} from "@open-base/core/compliance/incident/domain/incident-command"
import { saveIncident } from "@open-base/core/compliance/incident/application/save-incident"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(INCIDENT_STATUSES).optional(),
  kind: z.enum(INCIDENT_KINDS).optional(),
})

// @authorization permission - 在籍と事故の参照権限を検査し、状態と種類で絞った最新の版の一覧の項目だけを返し、名前や本文では検索させず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareIncidentActor(c, "incident:read")
    const query = c.req.valid("query")
    const data = await new IncidentRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と事故の参照と変更の権限を検査し、発見した日時と発見者を最初の版から変えず、発見者の主体と担当者の在籍を各所有者の公開操作で確かめて版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", incidentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareIncidentActor(c, "incident:write")
    const result = await saveIncident(
      { incidents: new IncidentRepository(actor) },
      command,
      key.data,
      actor.incident,
    )
    if (typeof result === "string") incidentFailure(result)
    return c.json(result)
  },
)
