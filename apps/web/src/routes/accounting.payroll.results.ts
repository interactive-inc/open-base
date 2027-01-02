import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { payrollResultInputSchema } from "@/api/http/accounting/payroll-result-input"
import { RecordPayrollResult } from "@open-base/core/accounting/payroll/application/record-payroll-result"
import { PayrollResultRepository } from "@open-base/core/accounting/payroll/infrastructure/repositories/payroll-result.repository"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"

const querySchema = catalogQuerySchema
  .safeExtend({
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    paid_from: z.iso.date().optional(),
    paid_to: z.iso.date().optional(),
    status: z.enum(["recorded", "voided"]).optional(),
  })
  .refine((query) => !query.paid_from || !query.paid_to || query.paid_from <= query.paid_to)

// @authorization permission - 在籍と、全員か本人の給与の結果の参照権限を検査し、全員を読む権限の無い人には本人の結果だけを返して、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const canReadAll = c.var.session?.hasPermission("payroll:read") === true
    const actor = await c.var.requireEmployedActor(canReadAll ? "payroll:read" : "payroll:read_own")
    const query = c.req.valid("query")
    if (!canReadAll && query.employee_id && query.employee_id !== actor.employeeId) {
      throw new HTTPException(403, { message: "payroll_result_own_only" })
    }
    const payrollResultRepository = new PayrollResultRepository(withRevisionAccess(c, actor))
    const data = await payrollResultRepository.list({
      ...query,
      employee_id: canReadAll ? query.employee_id : actor.employeeId,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と、給与の結果の変更と全員の参照の権限を検査し、最初の版では従業員が台帳にいるかを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", payrollResultInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("payroll:write", "payroll:read")
    const context = withRevisionAccess(c, actor)
    const employees = await new CompanyEmployeeDirectory(context).findForEmployeeIds([
      WorkforceIdValue.restore("employee", command.employee_id),
    ])
    if (employees instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const payrollResultRepository = new PayrollResultRepository(context)
    const recordPayrollResult = new RecordPayrollResult(context, { payrollResultRepository })
    const result = await recordPayrollResult.execute({
      ...command,
      key: key.data,
      isEmployeeKnown: employees.length === 1,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
