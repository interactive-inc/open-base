import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { CompanyNotFoundError } from "@open-base/core/company/kernel/domain/errors"
import { DefinitionResourceAdoptionReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/company-definitions/definition-resource-adoption-read.adapter"
import {
  CompanyAuthenticationRequiredError,
  CompanyAccessDeniedError,
  CompanyDatabaseUnavailableError,
  CompanyQueryInvalidError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization service - Company管理者が旧台帳撤去後も定義の移行証跡を参照する
export const GET = companyFactory.createHandlers(
  zValidator("param", z.object({ commandId: z.string().regex(/^\S{1,200}$/) }), (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  async (context) => {
    const actor = context.var.companyActor
    if (actor === undefined) {
      throw new CompanyAuthenticationRequiredError()
    }
    if (
      !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !actor.hasCapability("company:admin")
    ) {
      throw new CompanyAccessDeniedError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const definitionResourceAdoptionReadAdapter = new DefinitionResourceAdoptionReadAdapter({
      env: { ...context.env, DB: context.env.DB },
      var: context.var,
    })
    const record = await definitionResourceAdoptionReadAdapter.find(
      context.req.valid("param").commandId,
    )
    if (record instanceof Error) {
      throw new CompanyReadUnavailableError(record)
    }
    if (record === null) {
      throw toHttpException(
        new CompanyNotFoundError("定義の移行証跡が見つかりません", "definition_adoption_not_found"),
      )
    }
    return context.json(record)
  },
)
