import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { committeeInputSchema } from "@/api/http/safety/committee-input"
import { RecordCommittee } from "@open-base/core/safety/committee/application/record-committee"
import { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"

// @authorization permission - 在籍と委員会の記録の参照権限を検査し、構成の版を返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("committee:read")
    const context = withRevisionAccess(c, actor)
    const committeeRepository = new CommitteeRepository(context)
    const query = c.req.valid("query")
    const data = await committeeRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と委員会の記録の変更権限を検査し、委員が全員今日在籍していることを確かめて構成の版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", committeeInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("committee:write", "committee:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const committeeRepository = new CommitteeRepository(context)
    const recordCommittee = new RecordCommittee(context, {
      committeesRepository: committeeRepository,
    })
    const result = await recordCommittee.execute({
      ...command,
      key: key.data,
      areEmployeesActive: await c.var.employees.allActiveOn(
        command.members.map((member) => member.employee_id),
        today,
      ),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
