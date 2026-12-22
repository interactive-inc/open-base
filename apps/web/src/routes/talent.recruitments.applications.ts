import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { VerifyRequestApproval } from "@/api/http/verify-request-approval"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { ApplicationChangeValue } from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import { RecordApplication } from "@open-base/core/talent/recruitment/application/record-application"
import { ApplicationRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/application.repository"
import { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"

// @authorization permission - 在籍と採用の参照権限を検査し、応募が属する求人で選考に関わる人の応募だけを、閲覧を監査に記録してから返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("recruitment:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const applicationRepository = new ApplicationRepository(context)
    const data = await applicationRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と採用の変更権限を検査し、選考に関わる人であることを求人の版と同じバッチで照合する。内定はSystemの承認を確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ApplicationChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("recruitment:write", "recruitment:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const applicationsRepository = new ApplicationRepository(context)
    const postingsRepository = new PostingRepository(context)
    const recordApplication = new RecordApplication(context, {
      applicationsRepository,
      postingsRepository,
      approval: new VerifyRequestApproval(c),
    })
    const result = await recordApplication.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      employeeId: actor.employeeId,
      procedure: c.env.RECRUITMENT_OFFER_PROCEDURE,
      isHandoverEmployeeKnown:
        command.handover !== null && (await c.var.employees.exists(command.handover.employee_id)),
      at: actor.now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
