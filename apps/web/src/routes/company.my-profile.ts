/** /company/my-profile */
import { OpenCompanyRevisions } from "@open-base/core/company/organization/interface/operations/open-company-revisions"
import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/lib/employee-text"
import { UpdateEmployeePhone } from "@open-base/core/company/workforce/application/employees/update-employee-phone"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { EmployeeProfileRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee/employee-profile.repository"
import { EmployeeProfileSnapshotAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/employee-profile-snapshot.adapter"
import { EmployeeRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee/employee.repository"
import {
  CompanyAuthenticationRequiredError,
  CompanyBodyInvalidError,
  CompanyHeadersInvalidError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
  CompanyEmployeeNotFoundError,
  CompanyDatabaseUnavailableError,
} from "@/lib/company/errors"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import { zValidator } from "@hono/zod-validator"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization owner - 本人の人物表示と編集対象の版だけを読む
export const GET = companyFactory.createHandlers(async (context) => {
  const actor = context.var.companyActor
  if (actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (actor.employeeId === null || !actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID)) {
    throw new CompanyReadForbiddenError()
  }
  if (context.env.DB === undefined) {
    throw new CompanyDatabaseUnavailableError()
  }
  const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }
  const effectiveOn = context.var.companyBusinessDate.resolve({
    now: (context.var.companyClock?.() ?? new Date()).toISOString(),
    timeZone: context.env.COMPANY_TIME_ZONE,
  })
  if (effectiveOn instanceof Error) {
    throw new CompanyReadUnavailableError(effectiveOn)
  }
  const employeeProfileSnapshotAdapter = new EmployeeProfileSnapshotAdapter(c)
  const profile = await employeeProfileSnapshotAdapter.find({
    employeeId: actor.employeeId,
    effectiveOn,
  })
  if (profile instanceof Error) {
    throw new CompanyReadUnavailableError(profile)
  }
  if (profile !== null) {
    return context.json(
      {
        name: profile.person.readText("officialName"),
        phone: profile.person.readNullableText("phone") ?? null,
        profile: profile.version,
      },
      200,
    )
  }
  const employeeRepository = new EmployeeRepository({
    env: { DB: context.env.DB },
    var: context.var,
  })
  const employee = await employeeRepository.find({ id: actor.employeeId, asOf: effectiveOn })
  if (employee instanceof Error) {
    throw new CompanyReadUnavailableError(employee)
  }
  if (employee === null) {
    throw new CompanyEmployeeNotFoundError()
  }
  return context.json({ name: employee.officialName, phone: employee.phone, profile: null }, 200)
})

// @authorization owner - 本人のCompany連絡先だけを更新する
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

  zValidator(
    "json",
    z
      .object({
        phone: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .refine((value) => isCanonicalEmployeeText(value, 64))
          .nullable(),
        profile: z
          .object({
            employeeId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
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
    const c = { env: { ...context.env, DB: context.env.DB }, var: context.var }
    const employeeProfileRepository = new EmployeeProfileRepository(c)
    const companyRevisionRepository = new OpenCompanyRevisions(c)
    const updateEmployeePhone = new UpdateEmployeePhone(c, {
      employeeProfileRepository,
      companyRevisionRepository,
    })
    const result = await updateEmployeePhone.execute({
      actor,
      now: context.var.companyClock?.() ?? new Date(),
      ...context.req.valid("json"),
      commandId: context.req.valid("header")["idempotency-key"],
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    return context.json(
      { phone: result.phone, profile: result.profile, replayed: result.replayed },
      200,
    )
  },
)
