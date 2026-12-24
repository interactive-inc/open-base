/** /company/personnel-action-executions */
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { wirePersonnelActionInputSchema } from "@/api/http/company/personnel-action-input"
import { ApplyDirectPersonnelAction } from "@open-base/core/company/personnel/application/apply-direct-personnel-action"
import { PrepareDirectPersonnelAction } from "@open-base/core/company/personnel/application/prepare-direct-personnel-action"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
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
    if (actor === undefined) {
      throw new CompanyAuthenticationRequiredError()
    }
    // 機械の資格には、確定の権限があっても発令を確定させない。
    if (
      context.var.bearerReadAuthentication?.machineCredentialId != null ||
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
    const companyContext = withRevisionAccess(
      {
        env: {
          DB: context.env.DB,
          COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
          NOW: context.env.NOW,
        },
        var: context.var,
      },
      await context.var.requireCompanyAccess({ permission: "employee:lifecycle:apply" }),
    )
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
    const completion = new PersonnelActionCompletionAdapter(companyContext)
    const prepareDirectPersonnelAction = new PrepareDirectPersonnelAction(companyContext, {
      actions: new PersonnelActionAdapter(companyContext),
      completion,
    })
    const prepared = await prepareDirectPersonnelAction.execute({
      session,
      employeeId: employee.id,
      ...action,
      idempotencyKey,
      expectedCompanyRevision: body.expected_company_revision,
      expectedEmployeeRevision: body.expected_employee_revision,
      expectedOrganizationRevision: body.expected_organization_revision,
    })
    if (prepared instanceof CompanyOperationError) {
      throw toHttpException(prepared)
    }
    // 発令の前に承認を求める導入先は、確かめた内容（prepared.confirmed）をここで承認に回し、済んでから確定する。
    const applyDirectPersonnelAction = new ApplyDirectPersonnelAction(companyContext, {
      completion,
      persistence: new PersonnelActionPersistenceAdapter(companyContext),
    })
    const recorded = prepared.replayed
      ? prepared.action
      : await applyDirectPersonnelAction.execute({ confirmed: prepared.confirmed })
    if (recorded instanceof CompanyOperationError) {
      throw toHttpException(recorded)
    }
    return context.json(
      {
        id: recorded.id,
        kind: recorded.kind,
        event_on: recorded.eventOn,
        recorded_at: new Date(recorded.recordedAt * 1_000).toISOString(),
        source_type: recorded.sourceType,
        source_application_id: recorded.sourceApplicationId,
        corrects_action_id: recorded.correctsActionId,
        summary: recorded.summary,
        replayed: prepared.replayed,
      },
      prepared.replayed ? 200 : 201,
    )
  },
)
