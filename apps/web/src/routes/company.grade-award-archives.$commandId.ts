import { CompanyNotFoundError } from "@open-base/core/company/kernel/domain/errors"
import { GradeAwardArchiveReadAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/definitions/grade-award-archive-read.adapter"
import {
  CompanyAuthenticationRequiredError,
  CompanyAccessDeniedError,
  CompanyDatabaseUnavailableError,
  CompanyReadUnavailableError,
  CompanyQueryInvalidError,
} from "@/lib/company/errors"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import type { CompanyHttpEnvironment } from "@/lib/company/request-environment/company-request-environment"
import { createFactory } from "hono/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

const factory = createFactory<CompanyHttpEnvironment>()

// @authorization service - Company管理者が保全済みの原記録と保全主体を参照する
export const GET = factory.createHandlers(
  zValidator("param", z.object({ commandId: z.string().regex(/^\S{1,200}$/) }), (validation) => {
    if (!validation.success) throw new CompanyQueryInvalidError(validation.error)
  }),
  async (context) => {
    const actor = context.var.companyActor
    if (actor === undefined) throw new CompanyAuthenticationRequiredError()
    if (
      !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !actor.hasCapability("company:admin")
    )
      throw new CompanyAccessDeniedError()
    if (context.env.DB === undefined) throw new CompanyDatabaseUnavailableError()
    const archive = await new GradeAwardArchiveReadAdapter({ env: { DB: context.env.DB } }).find(
      context.req.valid("param").commandId,
    )
    if (archive instanceof Error) throw new CompanyReadUnavailableError(archive)
    if (archive === null)
      throw toHttpException(
        new CompanyNotFoundError("保全記録が見つかりません", "grade_award_archive_not_found"),
      )
    return context.json(archive)
  },
)
