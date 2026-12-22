import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError, UnavailableError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { definitionInput, definitionQuery } from "@/api/http/work/routine-input"
import { requireRoutinePermission } from "@/lib/routine/http/require-routine-permission"
import { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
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
    const authority = new CompanyAuthoritySnapshotGuard(c)
    const employees = new OpenCompanyEmployeeDirectory(c)
    const workExecutionRepository = new WorkExecutionRepository(c)
    const recordRoutineDefinition = new RecordRoutineDefinition(c, {
      authority,
      employees,
      workExecutionRepository,
    })
    const result = await recordRoutineDefinition.execute({ access, ...input })
    // 名簿を読めない失敗は、理由の文字列を応答の error に出さない。
    if (result instanceof UnavailableError) {
      throw new HTTPException(503, { cause: result })
    }
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
