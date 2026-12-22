import { ApplyResponsibilityResourceAdoption } from "@open-base/core/company/organization/application/organization/apply-responsibility-resource-adoption"
import {
  CompanyNotFoundError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResponsibilityResourceAdoptionSnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/responsibility-resource-adoption-snapshot.adapter"
import { ResponsibilityResourceAdoptionRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/responsibility-resource-adoption.repository"
import {
  CompanyAuthenticationRequiredError,
  CompanyAccessDeniedError,
  CompanyDatabaseUnavailableError,
  CompanyReadUnavailableError,
  CompanyQueryInvalidError,
  CompanyBodyInvalidError,
  CompanyHeadersInvalidError,
} from "@/lib/company/errors"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization service - 既定organizationのCompany管理者が既存責務の全履歴を確認する
export const GET = companyFactory.createHandlers(
  zValidator(
    "query",
    z.object({ employee_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/) }).strict(),
    (validation) => {
      if (!validation.success) {
        throw new CompanyQueryInvalidError(validation.error)
      }
    },
  ),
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
    const now = context.var.companyClock?.() ?? new Date()
    if (!Number.isSafeInteger(now.getTime()) || now.getTime() < 0) {
      throw new CompanyReadUnavailableError(new Error("invalid company clock"))
    }
    const observedOn = context.var.companyBusinessDate.resolve({
      now: now.toISOString(),
      timeZone: context.env.COMPANY_TIME_ZONE,
    })
    if (observedOn instanceof Error) {
      throw new CompanyReadUnavailableError(observedOn)
    }
    const responsibilityResourceAdoptionSnapshotAdapter =
      new ResponsibilityResourceAdoptionSnapshotAdapter({
        env: { ...context.env, DB: context.env.DB },
        var: context.var,
      })
    const snapshot = await responsibilityResourceAdoptionSnapshotAdapter.find(
      context.req.valid("query").employee_id,
    )
    if (snapshot instanceof Error) {
      throw new CompanyReadUnavailableError(snapshot)
    }
    if (snapshot === null) {
      throw toHttpException(
        new CompanyNotFoundError("従業員が見つかりません", "employee_not_found"),
      )
    }
    return context.json({
      snapshot: snapshot.value,
      snapshotDigest: snapshot.digest,
      expectedRevision: snapshot.value.organizationRevision ?? 0,
      observedOn,
    })
  },
)

// @authorization service - Company管理者が確認した責務履歴を接続する
export const POST = companyFactory.createHandlers(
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
        employeeId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
        expectedRevision: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - 10_000),
        snapshotDigest: z.string().regex(/^[a-f0-9]{64}$/),
        observedOn: z.string().date(),
        reason: z.string().trim().min(1).max(1000),
        mappings: z
          .array(
            z
              .object({
                periodId: z.string().regex(/^\S{1,255}$/),
                responsibilityId: z.string().regex(/^\S{1,255}$/),
                authorityScopeId: z.string().regex(/^\S{1,255}$/),
                existingResourceId: z
                  .string()
                  .regex(/^\S{1,255}$/)
                  .optional(),
              })
              .strict(),
          )
          .min(1)
          .max(1000),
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
    const now = context.var.companyClock?.() ?? new Date()
    if (!Number.isSafeInteger(now.getTime()) || now.getTime() < 0) {
      throw new CompanyReadUnavailableError(new Error("invalid company clock"))
    }
    const responsibilityResourceAdoptionRepository = new ResponsibilityResourceAdoptionRepository({
      env: { DB: context.env.DB, COMPANY_TIME_ZONE: context.env.COMPANY_TIME_ZONE },
      var: context.var,
    })
    const applyResponsibilityResourceAdoption = new ApplyResponsibilityResourceAdoption(c, {
      actor,
      responsibilityResourceAdoptionRepository,
      now,
    })
    const applied = await applyResponsibilityResourceAdoption.execute({
      ...context.req.valid("json"),
      commandId: context.req.valid("header")["idempotency-key"],
    })
    if (applied instanceof CompanyOperationError) {
      throw toHttpException(applied)
    }
    return context.json(applied, applied.replayed ? 200 : 201)
  },
)
