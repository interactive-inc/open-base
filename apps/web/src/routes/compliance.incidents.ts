import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { incidentCalendar } from "@/api/http/compliance/incident-calendar"
import { RecordIncident } from "@open-base/core/compliance/incident/application/record-incident"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: IncidentChange.schema.shape.status.optional(),
  kind: IncidentChange.schema.shape.kind.optional(),
})

// @authorization permission - 在籍と事故の参照権限を検査し、状態と種類で絞った最新の版の一覧の項目だけを返し、名前や本文では検索させず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("incident:read")
    incidentCalendar(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const incidentRepository = new IncidentRepository(context)
    const data = await incidentRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と事故の参照と変更の権限を検査し、発見した日時と発見者を最初の版から変えず、発見者の主体と担当者の在籍を各所有者の公開操作で確かめて版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", IncidentChange.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("incident:write", "incident:read")
    const calendar = incidentCalendar(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const incidentsRepository = new IncidentRepository(context)
    const directoryAdapter = new IncidentDirectoryAdapter(context)
    const recordIncident = new RecordIncident(context, {
      incidentsRepository,
      directoryAdapter,
    })
    const result = await recordIncident.execute({
      ...command,
      key: key.data,
      now: actor.now,
      today: calendar.today,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
