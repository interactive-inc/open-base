import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { definitionInput } from "@/api/http/work/routine-definition-input"
import { definitionQuery } from "@/api/http/work/routine-definition-query"
import { requireRoutinePermission } from "@/api/http/work/require-routine-permission"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { RecordRoutineDefinition } from "@open-base/core/work/routine/application/record-routine-definition"

// @authorization permission - 業務実行台帳の参照権限を要求する
export const GET = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("query", definitionQuery),
  requireRoutinePermission("routine:read"),
  async (c) => {
    const access = c.var.routineAccess
    const query = c.req.valid("query")
    const workExecutionRepository = new WorkExecutionRepository(c)
    const data = await workExecutionRepository.definitions(access, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 人の管理権限と責任者の在籍を検査する
export const POST = factory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", definitionInput),
  requireRoutinePermission("routine:manage"),
  async (c) => {
    const access = c.var.routineAccess
    const input = c.req.valid("json")
    const owner = await new CompanyEmployeeDirectory(c).findById(
      WorkforceIdValue.restoreOpaque("employee", input.owner_employee_id),
    )
    // 名簿を読めない失敗は、理由の文字列を応答の error に出さない。
    if (owner instanceof Error) {
      throw new HTTPException(503, { cause: owner })
    }
    const workExecutionRepository = new WorkExecutionRepository(c)
    const recordRoutineDefinition = new RecordRoutineDefinition(c, { workExecutionRepository })
    const result = await recordRoutineDefinition.execute({
      access,
      isOwnerActive: owner?.employment?.status === "ACTIVE",
      ...input,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
