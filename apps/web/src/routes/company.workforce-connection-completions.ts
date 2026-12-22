import { CompleteWorkforceConnection } from "@open-base/core/company/workforce/application/employees/complete-workforce-connection"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { WorkforceConnectionCompletionRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee/workforce-connection-completion.repository"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import {
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyHeadersInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization permission - Company管理者だけが接続の状態と完了の記録を読む
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (
    !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
    !actor.hasCapability("company:admin")
  ) {
    throw new CompanyReadForbiddenError()
  }
  const database = context.env.DB
  if (database === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }
  const workforceConnectionCompletionRepository = new WorkforceConnectionCompletionRepository({
    env: { ...context.env, DB: database },
    var: context.var,
  })
  const status = await workforceConnectionCompletionRepository.status()
  if (status instanceof Error) {
    throw new CompanyReadUnavailableError(status)
  }
  return context.json(status)
})

// @authorization service - Company管理資格と全件の接続をapplicationとDBで再検査して一度だけ記録する
export const POST = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({ "idempotency-key": z.string().regex(/^\S{1,255}$/) }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyHeadersInvalidError(validation.error)
      }
    },
  ),
  zValidator(
    "json",
    z.object({ reason: z.string().trim().min(1).max(2000) }).strict(),
    (validation) => {
      if (!validation.success) {
        throw new CompanyBodyInvalidError(validation.error)
      }
    },
  ),
  async (context) => {
    const actor = context.var.companyActor
    if (actor === undefined) {
      throw new CompanyAuthenticationRequiredError()
    }
    const database = context.env.DB
    if (database === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const c = { env: { ...context.env, DB: database }, var: context.var }
    const clock = context.var.companyClock
    const workforceConnectionCompletionRepository = new WorkforceConnectionCompletionRepository(c)
    const completeWorkforceConnection = new CompleteWorkforceConnection(c, {
      actor,
      workforceConnectionCompletionRepository,
      now: clock === undefined ? new Date() : clock(),
    })
    const result = await completeWorkforceConnection.execute({
      commandId: context.req.valid("header")["idempotency-key"],
      reason: context.req.valid("json").reason,
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    const { replayed, ...completion } = result
    return context.json(completion, replayed ? 200 : 201)
  },
)
