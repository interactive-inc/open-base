import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { externalIdentityFactory } from "@/api/http/company/external-identity-factory"
import { ApplyExternalIdentities } from "@open-base/core/company/profile/application/apply-external-identities"
import { ExternalIdentityImportRepository } from "@open-base/core/company/profile/infrastructure/repositories/external-identity-import.repository"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { authenticateSystemMachineAccessToken } from "@/api/http/system/authenticate-system-machine-access-token"
import { CompanyExternalIdentityImportError } from "@/api/http/company/errors"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const responseSchema = z
  .object({
    created: z.number().int().nonnegative(),
    updated: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    organization_revision: z.number().int().positive(),
    replayed: z.boolean(),
  })
  .strict()

// @authorization machine - Systemの機械tokenとprovider scopeを検査してCompanyの正本へ取り込む
export const POST = externalIdentityFactory.createHandlers(
  authenticateSystemMachineAccessToken,
  zValidator(
    "json",
    z
      .object({
        command_id: z.string().regex(/^\S{1,200}$/),
        expected_revision: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - 1),
        reason: z.string().trim().min(1).max(2_000),
        identities: z
          .array(
            z
              .object({
                subject: z
                  .string()
                  .min(1)
                  .max(255)
                  .regex(/^[\x20-\x7e]+$/),
                source_revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
                email: z.email().max(254),
                name: z.string().trim().min(1).max(200),
                account_id: z.uuid().lowercase().nullable().default(null),
                initial_role_id: z.uuid().lowercase().nullable().default(null),
                new_employee: z
                  .object({
                    hire_date: z
                      .string()
                      .refine((value): boolean => CalendarDateValue.isValid(value)),
                    employment_type: z.enum(EmploymentTypeValue.types),
                  })
                  .strict()
                  .nullable()
                  .default(null),
              })
              .strict(),
          )
          .min(1)
          .max(25),
      })
      .strict(),
  ),
  async (c) => {
    const claims = c.var.systemAccessToken
    if (claims?.machineCredentialId === undefined) {
      throw new CompanyExternalIdentityImportError("forbidden")
    }
    const body = c.req.valid("json")
    const externalIdentityImportRepository = new ExternalIdentityImportRepository(c)
    const applyExternalIdentities = new ApplyExternalIdentities(c, {
      externalIdentityImportRepository,
    })
    const result = await applyExternalIdentities.execute({
      actor: {
        accountId: claims.sub,
        tokenVersion: claims.ver,
        credentialId: claims.machineCredentialId,
        issuedAtMs: claims.issuedAtMs,
      },
      now: c.var.now(),
      commandId: body.command_id,
      expectedRevision: body.expected_revision,
      reason: body.reason,
      identities: body.identities.map((identity) => ({
        subject: identity.subject,
        sourceRevision: identity.source_revision,
        email: identity.email,
        name: identity.name,
        accountId:
          identity.account_id === null
            ? null
            : new AccountIdValue({ value: identity.account_id }).value,
        initialRoleId:
          identity.initial_role_id === null
            ? null
            : new IamRoleIdValue({ value: identity.initial_role_id }).value,
        newEmployee:
          identity.new_employee === null
            ? null
            : {
                hireDate: identity.new_employee.hire_date,
                employmentType: identity.new_employee.employment_type,
              },
      })),
    })
    if (result.kind === "forbidden") {
      throw new CompanyExternalIdentityImportError("forbidden")
    }
    if (result.kind === "invalid") {
      throw new CompanyExternalIdentityImportError("invalid", result.reason)
    }
    if (result.kind === "conflict") {
      throw new CompanyExternalIdentityImportError("conflict", result.reason)
    }
    if (result.kind === "unavailable") {
      throw new CompanyExternalIdentityImportError("unavailable")
    }
    return c.json(
      responseSchema.parse({
        ...result.summary,
        organization_revision: result.organizationRevision,
        replayed: result.replayed,
      }),
      200,
    )
  },
)
