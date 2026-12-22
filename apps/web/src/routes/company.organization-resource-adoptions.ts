import { ApplyOrganizationResourceAdoption } from "@open-base/core/company/organization/application/organization/apply-organization-resource-adoption"
import {
  CompanyNotFoundError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { OrganizationResourceAdoptionSnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/organization-resource-adoption-snapshot.adapter"
import { OrganizationResourceAdoptionRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization/organization-resource-adoption.repository"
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

// @authorization service - 既定organizationのCompany管理者が既存組織の全履歴を確認する
export const GET = companyFactory.createHandlers(
  zValidator(
    "query",
    z
      .object({ organization_unit_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/) })
      .strict(),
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
    const observedOn = context.var.companyBusinessDate.resolve({
      now: (context.var.companyClock?.() ?? new Date()).toISOString(),
      timeZone: context.env.COMPANY_TIME_ZONE,
    })
    if (observedOn instanceof Error) {
      throw new CompanyReadUnavailableError(observedOn)
    }
    const organizationResourceAdoptionSnapshotAdapter =
      new OrganizationResourceAdoptionSnapshotAdapter({
        env: { ...context.env, DB: context.env.DB },
        var: context.var,
      })
    const snapshot = await organizationResourceAdoptionSnapshotAdapter.find(
      context.req.valid("query").organization_unit_id,
    )
    if (snapshot instanceof Error) {
      throw new CompanyReadUnavailableError(snapshot)
    }
    if (snapshot === null) {
      throw toHttpException(
        new CompanyNotFoundError("組織が見つかりません", "organization_unit_not_found"),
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

// @authorization service - Company管理者が確認した組織履歴を接続する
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
        organizationUnitId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
        expectedRevision: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - 100),
        snapshotDigest: z.string().regex(/^[a-f0-9]{64}$/),
        observedOn: z.string().date(),
        reason: z.string().trim().min(1).max(1000),
        initializationConfirmation: z
          .object({
            startsOn: z.string().date(),
            evidenceReferences: z
              .array(
                z
                  .object({
                    context: z.string().trim().min(1).max(100),
                    kind: z.string().trim().min(1).max(100),
                    id: z.string().trim().min(1).max(512),
                    version: z.string().trim().min(1).max(255),
                  })
                  .strict(),
              )
              .min(1)
              .max(20),
          })
          .strict()
          .optional(),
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
    const organizationResourceAdoptionRepository = new OrganizationResourceAdoptionRepository(c)
    const applyOrganizationResourceAdoption = new ApplyOrganizationResourceAdoption(c, {
      actor,
      organizationResourceAdoptionRepository,
      now: context.var.companyClock?.() ?? new Date(),
    })
    const applied = await applyOrganizationResourceAdoption.execute({
      ...context.req.valid("json"),
      commandId: context.req.valid("header")["idempotency-key"],
    })
    if (applied instanceof CompanyOperationError) {
      throw toHttpException(applied)
    }
    return context.json(applied, applied.replayed ? 200 : 201)
  },
)
