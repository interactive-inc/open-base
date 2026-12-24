/** /company/personnel-action-executions */
import { wirePersonnelActionInputSchema } from "@/api/http/company/personnel-action-input"
import { createDirectPersonnelAction } from "@/api/http/company/create-direct-personnel-action"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { EmployeeRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee.repository"
import {
  CompanyAccessDeniedError,
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyEmployeeIdentityRequiredError,
  CompanyEmployeeNotFoundError,
  CompanyIdempotencyKeyRequiredError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { toHttpException } from "@/api/http/company/to-http-exception"
import { resolvePersonnelActionInput } from "@/api/http/company/resolve-personnel-action-input"
import { toCompanyPersonnelSession } from "@/api/http/company/to-company-personnel-session"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { AuthorizeMachineOperation } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"

const requestSchema = z.object({
  action: wirePersonnelActionInputSchema,
  expected_company_revision: z.number().int().nonnegative(),
  expected_employee_revision: z.number().int().nonnegative(),
  expected_organization_revision: z.number().int().nonnegative().nullable(),
})

// @authorization permission - employee:lifecycle:applyを入口で確かめ、保存と同じバッチで確かめ直す
export const POST = companyFactory.createHandlers(
  zValidator("json", requestSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyBodyInvalidError(validation.error)
    }
  }),
  async (context) => {
    const actor = context.var.companyActor
    if (actor === undefined || context.var.accountTokenVersion === undefined) {
      throw new CompanyAuthenticationRequiredError()
    }
    if (
      !actor.hasPermission("employee:write") ||
      (!actor.organizationIds.includes(CompanyOrganizationIdValue.DEFAULT) &&
        !actor.organizationIds.includes("*"))
    ) {
      throw new CompanyAccessDeniedError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const session = toCompanyPersonnelSession(actor)
    if (session === null) {
      throw new CompanyEmployeeIdentityRequiredError()
    }
    const idempotencyKey = context.req.header("Idempotency-Key")
    if (idempotencyKey === undefined) {
      throw new CompanyIdempotencyKeyRequiredError()
    }
    const machineActor = context.var.accountMachineActor
    const now = context.var.companyClock?.() ?? new Date(context.env.NOW ?? Date.now())
    const companyContext = {
      env: {
        DB: context.env.DB,
        COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
        NOW: context.env.NOW,
      },
      var: context.var,
    }
    let authorization
    if (machineActor == null) {
      const authorizeHumanOperation = new AuthorizeHumanOperation(companyContext)
      authorization = await authorizeHumanOperation.execute({
        accountId: actor.accountId,
        tokenVersion: context.var.accountTokenVersion,
        sessionFamilyId: context.var.accountSessionFamilyId ?? null,
        permissions: ["employee:lifecycle:apply"],
        now,
      })
    } else {
      const authorizeMachineOperation = new AuthorizeMachineOperation(companyContext)
      authorization = await authorizeMachineOperation.prepare({
        actor: machineActor,
        resource: null,
        permissions: ["employee:lifecycle:apply"],
        now,
      })
    }
    if (authorization === "forbidden") {
      throw new CompanyAccessDeniedError()
    }
    if (authorization instanceof Error) {
      throw new CompanyReadUnavailableError(authorization)
    }
    const body = context.req.valid("json")
    const action = await resolvePersonnelActionInput(
      companyContext,
      body.action,
      body.expected_company_revision,
    )
    if (action instanceof CompanyOperationError) {
      throw toHttpException(action)
    }
    const employeeCode =
      action.kind === "corrected" ? action.replacementAction.employeeCode : action.employeeCode
    const employeeRepository = new EmployeeRepository(companyContext)
    const employee = await employeeRepository.find({
      code: employeeCode,
    })
    if (employee instanceof Error) {
      throw new CompanyReadUnavailableError(employee)
    }
    if (employee === null) {
      throw new CompanyEmployeeNotFoundError()
    }
    const directPersonnelAction = createDirectPersonnelAction(companyContext)
    const result = await directPersonnelAction.execute({
      session,
      employeeId: employee.id,
      ...action,
      idempotencyKey,
      expectedCompanyRevision: body.expected_company_revision,
      expectedEmployeeRevision: body.expected_employee_revision,
      expectedOrganizationRevision: body.expected_organization_revision,
      authorizationAssertions:
        "assertions" in authorization ? authorization.assertions : authorization,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    return context.json(
      {
        id: result.action.id,
        kind: result.action.kind,
        event_on: result.action.eventOn,
        recorded_at: new Date(result.action.recordedAt * 1_000).toISOString(),
        source_type: result.action.sourceType,
        source_application_id: result.action.sourceApplicationId,
        corrects_action_id: result.action.correctsActionId,
        summary: result.action.summary,
        replayed: result.replayed,
      },
      result.replayed ? 200 : 201,
    )
  },
)
