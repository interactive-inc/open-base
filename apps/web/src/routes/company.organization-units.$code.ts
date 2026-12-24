import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ValidateOrganizationChangeAdapter } from "@open-base/core/company/organization/infrastructure/adapters/validate-organization-change.adapter"
import { DeleteOrganizationUnit } from "@open-base/core/company/organization/application/delete-organization-unit"
import { UpdateOrganizationUnit } from "@open-base/core/company/organization/application/update-organization-unit"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { CurrentOrganizationReadModelAdapter } from "@open-base/core/company/organization/infrastructure/adapters/current-organization-read-model.adapter"
import { OrganizationWorkforceChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-workforce-change.repository"
import {
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyIdempotencyKeyRequiredError,
  CompanyOrganizationUnitNotFoundError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { toHttpException } from "@/api/http/company/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

// @authorization permission - company:read capabilityで組織単位を読む
export const GET = companyFactory.createHandlers(
  zValidator("param", z.object({ code: z.string().trim().min(1).max(64) }), (validation) => {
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
      !actor.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT) ||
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
    const unit = organization.departments.find(
      (candidate) => candidate.code === context.req.valid("param").code,
    )
    if (unit === undefined) {
      throw new CompanyOrganizationUnitNotFoundError()
    }

    return context.json(
      {
        id: unit.id,
        code: unit.code,
        name: unit.name,
        parent_code: unit.parentCode,
        manager_employee_code: organization.managerByDepartmentCode.get(unit.code) ?? null,
        organization_revision: organization.organizationRevision,
        as_of: organization.asOf,
      },
      200,
    )
  },
)

// @authorization permission - org:writeで組織単位の訂正revisionを追記する
export const PUT = companyFactory.createHandlers(
  zValidator("header", z.object({ "idempotency-key": z.string() }), (validation) => {
    if (!validation.success) {
      throw new CompanyIdempotencyKeyRequiredError()
    }
  }),
  zValidator("param", z.object({ code: z.string().trim().min(1).max(64) }), (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  zValidator(
    "json",
    z.object({
      expected_organization_revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      expected_as_of: z.iso.date(),
      name: z.string().trim().min(1).max(200),
      parent_code: z.string().trim().min(1).max(64).nullable().optional(),
    }),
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
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const operationId = context.req.valid("header")["idempotency-key"]
    const company = withRevisionAccess(
      {
        env: {
          DB: context.env.DB,
          COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
          NOW: context.env.NOW,
        },
        var: context.var,
      },
      await context.var.requireCompanyAccess(),
    )
    const body = context.req.valid("json")
    const organizationWorkforceChangeRepository = new OrganizationWorkforceChangeRepository(company)
    const validator = new ValidateOrganizationChangeAdapter(company)
    const updateOrganizationUnit = new UpdateOrganizationUnit(company, {
      organizationWorkforceChangeRepository,
      validator,
    })
    const result = await updateOrganizationUnit.execute({
      actor,
      operationId,
      code: context.req.valid("param").code,
      expectedOrganizationRevision: body.expected_organization_revision,
      expectedAsOf: body.expected_as_of,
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
      200,
    )
  },
)

// @authorization permission - org:writeで組織単位の無効化revisionを追記する
export const DELETE = companyFactory.createHandlers(
  zValidator("header", z.object({ "idempotency-key": z.string() }), (validation) => {
    if (!validation.success) {
      throw new CompanyIdempotencyKeyRequiredError()
    }
  }),
  zValidator("param", z.object({ code: z.string().trim().min(1).max(64) }), (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  zValidator(
    "json",
    z.object({
      expected_organization_revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      expected_as_of: z.iso.date(),
    }),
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
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const operationId = context.req.valid("header")["idempotency-key"]
    const company = withRevisionAccess(
      {
        env: {
          DB: context.env.DB,
          COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
          NOW: context.env.NOW,
        },
        var: context.var,
      },
      await context.var.requireCompanyAccess(),
    )
    const body = context.req.valid("json")
    const organizationWorkforceChangeRepository = new OrganizationWorkforceChangeRepository(company)
    const validator = new ValidateOrganizationChangeAdapter(company)
    const deleteOrganizationUnit = new DeleteOrganizationUnit(company, {
      organizationWorkforceChangeRepository,
      validator,
    })
    const result = await deleteOrganizationUnit.execute({
      actor,
      operationId,
      expectedOrganizationRevision: body.expected_organization_revision,
      expectedAsOf: body.expected_as_of,
      code: context.req.valid("param").code,
      now: context.var.companyClock?.() ?? new Date(),
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    return context.body(null, 204)
  },
)
