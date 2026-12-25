import { ReadUnitAccess } from "@open-base/core/company/organization/interface/queries/read-unit-access"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { companyFactory } from "@/api/http/company/factory"

// @authorization owner - 本人が記録を置ける集まりだけを返す
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (!actor.canUseUnits()) {
    throw new CompanyReadForbiddenError()
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const access = await new ReadUnitAccess({
    env: { ...context.env, DB: context.env.DB },
    var: context.var,
  }).execute({ accountId: actor.accountId })
  if (access instanceof Error) {
    throw new CompanyReadUnavailableError(access)
  }

  return context.json(
    { writable_unit_ids: access.writableUnitIds, default_unit_id: access.defaultUnitId },
    200,
  )
})
