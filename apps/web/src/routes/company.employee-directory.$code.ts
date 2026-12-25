/** /company/employee-directory/:code */
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import { UpdateEmployeeName } from "@open-base/core/company/change/application/update-employee-name"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { EmployeeProfileRepository } from "@open-base/core/company/change/infrastructure/repositories/employee-profile.repository"
import { ReadEmployeeExternalAccounts } from "@open-base/core/company/workforce/interface/queries/read-employee-external-accounts"
import { ReadEmployeeProfileSnapshot } from "@open-base/core/company/workforce/interface/queries/read-employee-profile-snapshot"
import {
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyHeadersInvalidError,
  CompanyDatabaseUnavailableError,
  CompanyEmployeeNotFoundError,
  CompanyQueryInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"
import { toHttpException } from "@/api/http/company/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/api/http/company/factory"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const paramSchema = z.object({ code: z.string().trim().min(1).max(64) })

// @authorization permission - employee:readで従業員詳細を読む
export const GET = companyFactory.createHandlers(
  zValidator("param", paramSchema, (validation) => {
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
      !actor.hasPermission("employee:read")
    ) {
      throw new CompanyReadForbiddenError()
    }
    if (context.env.DB === undefined) {
      throw new CompanyDatabaseUnavailableError()
    }
    const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }
    const companyEmployeeDirectoryReadAdapter = new CompanyEmployeeDirectory({
      ...c,
      env: {
        DB: context.env.DB,
        COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE,
        ...(context.var.companyClock === undefined
          ? {}
          : { NOW: context.var.companyClock().toISOString() }),
      },
    })
    const employee = await companyEmployeeDirectoryReadAdapter.findByCode(
      context.req.valid("param").code,
    )
    if (employee instanceof Error) {
      throw new CompanyReadUnavailableError(employee)
    }
    if (employee === null || employee.employeeCode === null) {
      throw new CompanyEmployeeNotFoundError()
    }
    const effectiveOn = context.var.companyBusinessDate.resolve({
      now: (context.var.companyClock?.() ?? new Date()).toISOString(),
      timeZone: context.env.COMPANY_TIME_ZONE,
    })
    if (effectiveOn instanceof Error) {
      throw new CompanyReadUnavailableError(effectiveOn)
    }
    const readEmployeeProfileSnapshot = new ReadEmployeeProfileSnapshot(c)
    const profile = await readEmployeeProfileSnapshot.execute({
      employeeId: employee.id,
      effectiveOn,
    })
    if (profile instanceof Error) {
      throw new CompanyReadUnavailableError(profile)
    }
    if (profile === null) {
      throw new CompanyEmployeeNotFoundError()
    }
    const externalAccounts = await new ReadEmployeeExternalAccounts(c).execute({
      employeeId: employee.id,
    })
    if (externalAccounts instanceof Error) {
      throw new CompanyReadUnavailableError(externalAccounts)
    }
    return context.json(
      {
        code: employee.employeeCode,
        name: profile.person.readText("officialName"),
        profile: profile.version,
        dept_name: employee.primaryAssignment?.organizationUnitName ?? null,
        position: employee.primaryAssignment?.positionTitle ?? null,
        email: employee.email ?? "",
        status:
          employee.employment?.status === "ACTIVE"
            ? "active"
            : employee.employment?.status === "ON_LEAVE"
              ? "leave"
              : employee.employment?.status === "TERMINATED"
                ? "retired"
                : "inactive",
        external_accounts: externalAccounts,
      },
      200,
    )
  },
)

// @authorization permission - employee:write:basicをApplicationで検証する
export const PUT = companyFactory.createHandlers(
  zValidator(
    "header",
    z.object({ "idempotency-key": z.string().regex(/^\S{1,200}$/) }),
    (validation) => {
      if (!validation.success) {
        throw new CompanyHeadersInvalidError(validation.error)
      }
    },
  ),

  zValidator("param", paramSchema, (validation) => {
    if (!validation.success) {
      throw new CompanyQueryInvalidError(validation.error)
    }
  }),
  zValidator(
    "json",
    z
      .object({
        name: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .refine((value) => new EmployeeTextValue({ field: "officialName", value }).isCanonical),
        profile: z
          .object({
            employeeId: z.string().regex(/^\S{1,128}$/),
            organizationRevision: z
              .number()
              .int()
              .nonnegative()
              .max(Number.MAX_SAFE_INTEGER - 1),
            personRevision: z
              .number()
              .int()
              .positive()
              .max(Number.MAX_SAFE_INTEGER - 1),
            effectiveOn: z.string().date(),
          })
          .strict(),
        reason: z.string().trim().min(1).max(1500),
      })
      .strict(),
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
    const c = withRevisionAccess(
      { env: { ...context.env, DB: context.env.DB }, var: context.var },
      await context.var.requireCompanyAccess(),
    )
    const employeeProfileRepository = new EmployeeProfileRepository(c)
    const updateEmployeeName = new UpdateEmployeeName(c, {
      employeeProfileRepository,
    })
    const result = await updateEmployeeName.execute({
      actor,
      now: context.var.companyClock?.() ?? new Date(),
      code: context.req.valid("param").code,
      officialName: context.req.valid("json").name,
      profile: context.req.valid("json").profile,
      reason: context.req.valid("json").reason,
      commandId: context.req.valid("header")["idempotency-key"],
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    return context.json(
      {
        code: result.employeeCode,
        name: result.officialName,
        profile: result.profile,
        replayed: result.replayed,
      },
      200,
    )
  },
)
