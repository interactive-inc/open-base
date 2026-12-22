import { ValidateOrganizationChange } from "@open-base/core/company/organization/interface/operations/validate-organization-change"
import { CreateOrganizationUnit } from "@open-base/core/company/organization/application/organization/create-organization-unit"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { CurrentOrganizationReadModelAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/current-organization-read-model.adapter"
import { OrganizationWorkforceChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/organization-workforce-change.repository"
import {
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyIdempotencyKeyRequiredError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/lib/company/errors"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization permission - Company Actor の company:read capabilityで組織単位を読む
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (
    !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
    !actor.hasCapability("company:read")
  ) {
    throw new CompanyReadForbiddenError()
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }

  const currentOrganizationReadModelAdapter = new CurrentOrganizationReadModelAdapter({
    env: {
      DB: context.env.DB,
      COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
      ...(context.var.companyClock === undefined
        ? {}
        : { NOW: context.var.companyClock().toISOString() }),
    },
    var: context.var,
  })
  const organization = await currentOrganizationReadModelAdapter.loadCurrentOrganization()
  if (organization instanceof Error) {
    throw new CompanyReadUnavailableError(organization)
  }

  return context.json(
    organization.departments.map((unit) => ({
      id: unit.id,
      code: unit.code,
      name: unit.name,
      parent_code: unit.parentCode,
      manager_employee_code: organization.managerByDepartmentCode.get(unit.code) ?? null,
      organization_revision: organization.organizationRevision,
      as_of: organization.asOf,
    })),
    200,
  )
})

// @authorization permission - org:writeで組織単位を新設する
export const POST = companyFactory.createHandlers(
  zValidator(
    "json",
    z.object({
      code: z.string().trim().min(1).max(64),
      name: z.string().trim().min(1).max(200),
      parent_code: z.string().trim().min(1).max(64).nullable().optional(),
    }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyBodyInvalidError(validation.error)
      }
    },
  ),
  zValidator("header", z.object({ "idempotency-key": z.string() }), (validation) => {
    if (!validation.success) {
      throw new CompanyIdempotencyKeyRequiredError()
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
    const operationId = context.req.valid("header")["idempotency-key"]
    const company = {
      env: {
        DB: context.env.DB,
        COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
        NOW: context.env.NOW,
      },
      var: context.var,
    }
    const body = context.req.valid("json")
    const organizationWorkforceChangeRepository = new OrganizationWorkforceChangeRepository(company)
    const validator = new ValidateOrganizationChange(company)
    const createOrganizationUnit = new CreateOrganizationUnit(company, {
      organizationWorkforceChangeRepository,
      validator,
    })
    const result = await createOrganizationUnit.execute({
      actor,
      operationId,
      code: body.code,
      officialName: body.name,
      parentCode: body.parent_code ?? null,
      now: context.var.companyClock?.() ?? new Date(),
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    return context.json(
      {
        id: result.id,
        code: result.code,
        name: result.name,
        parent_code: result.parentCode,
        manager_employee_code: null,
      },
      result.replayed ? 200 : 201,
    )
  },
)
