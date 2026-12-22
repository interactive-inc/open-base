import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { GetLifecycleState } from "@/lib/company/operations/employee-lifecycle/get-lifecycle-state"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { EmployeeRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee/employee.repository"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyEmployeeNotFoundError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { toLifecycleAssignmentResponse } from "@/lib/company/operations/to-lifecycle-assignment-response"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { z } from "zod"

// @authorization permission - 本人またはemployee:readで現在の人事状態を読む
export const GET = companyFactory.createHandlers(
  zValidator("param", z.object({ code: z.string().trim().min(1).max(64) })),
  zValidator("query", z.object({ as_of: z.string().date().optional() }), (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
    const actor = context.var.companyActor
    if (actor === undefined) {
      throw new CompanyAuthenticationRequiredError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const companyContext = {
      env: {
        DB: context.env.DB,
        COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
        NOW: context.env.NOW,
      },
      var: context.var,
    }
    const asOf = context.req.valid("query").as_of
    const employeeRepository = new EmployeeRepository(companyContext)
    const employee = await employeeRepository.find({
      code: context.req.valid("param").code,
      asOf: asOf === undefined ? undefined : CalendarDateValue.restore(asOf),
    })
    if (employee instanceof Error) {
      throw new CompanyReadUnavailableError(employee)
    }
    if (employee === null) {
      if (!actor.hasPermission("employee:read")) {
        throw new CompanyReadForbiddenError()
      }
      throw new CompanyEmployeeNotFoundError()
    }
    if (actor.employeeId !== employee.id && !actor.hasPermission("employee:read")) {
      throw new CompanyReadForbiddenError()
    }
    const getLifecycleState = new GetLifecycleState(companyContext)
    const state = await getLifecycleState.run({
      employeeId: employee.id,
      asOf: context.req.valid("query").as_of,
    })
    if (state instanceof CompanyOperationError) {
      throw toHttpException(state)
    }
    return context.json(
      {
        employee_code: state.employeeCode,
        as_of: state.asOf,
        status: state.status,
        employment_period_id: state.employmentPeriodId,
        primary_assignment:
          state.primaryAssignment === null
            ? null
            : toLifecycleAssignmentResponse(state.primaryAssignment),
        concurrent_assignments: state.concurrentAssignments.map(toLifecycleAssignmentResponse),
        responsibility_department_codes: state.responsibilityDepartmentCodes,
        employee_revision: state.employeeRevision,
        organization_revision: state.organizationRevision,
      },
      200,
    )
  },
)
