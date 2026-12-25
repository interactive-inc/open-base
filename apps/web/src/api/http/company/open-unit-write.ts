import type { Context as HonoContext } from "hono"
import { UnitRepository } from "@open-base/core/company/organization/infrastructure/repositories/unit.repository"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
} from "@/api/http/company/errors"

/** 集まりへ書く主体と実行環境を用意する。誰がどの集まりを変えられるかは、ユースケースが決める。 */
export async function openUnitWrite(context: HonoContext<CompanyHttpEnvironment>) {
  if (context.var.companyActor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const company = withRevisionAccess(
    { env: { ...context.env, DB: context.env.DB }, var: context.var },
    await context.var.requireCompanyAccess(),
  )

  return { actor: context.var.companyActor, company, deps: { units: new UnitRepository(company) } }
}
