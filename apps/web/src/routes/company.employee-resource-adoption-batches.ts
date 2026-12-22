import { ApplyEmployeeResourceAdoptionBatch } from "@open-base/core/company/workforce/application/employees/apply-employee-resource-adoption-batch"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { EmployeeResourceAdoptionBatchRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee-resource-adoption/employee-resource-adoption-batch.repository"
import {
  CompanyAuthenticationRequiredError,
  CompanyDatabaseUnavailableError,
  CompanyBodyInvalidError,
  CompanyHeadersInvalidError,
} from "@/lib/company/errors"
import { toHttpException } from "@/lib/company/operations/to-http-exception"
import { companyFactory } from "@/lib/company/request-environment/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

// @authorization service - Company管理者が確認した既存履歴を全員まとめて接続する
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
        expectedRevision: z
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER - 100),
        observedOn: z.string().date(),
        reason: z.string().trim().min(1).max(1500),
        employees: z
          .array(
            z
              .object({
                employeeId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
                snapshotDigest: z.string().regex(/^[a-f0-9]{64}$/),
                terminationBoundaryCorrection: z
                  .object({
                    employmentId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
                    endsOn: z.string().date(),
                  })
                  .strict()
                  .optional(),
                corrections: z
                  .array(
                    z
                      .object({
                        organizationId: z.literal(COMPANY_DEFAULT_ORGANIZATION_ID),
                        type: z.enum(["person", "employee", "employment"]),
                        id: z.string().regex(/^\S{1,255}$/),
                        revision: z.number().int().positive().max(100),
                        state: z.enum(["active", "void"]),
                        effectiveFrom: z.string().date(),
                        effectiveTo: z.string().date().nullable(),
                        attributes: z.record(z.string(), z.string().nullable()),
                      })
                      .strict(),
                  )
                  .min(1)
                  .max(20)
                  .optional(),
              })
              .strict(),
          )
          .min(1)
          .max(250)
          .refine(
            (employees) =>
              new Set(employees.map((employee) => employee.employeeId)).size === employees.length,
          ),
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
    const body = context.req.valid("json")
    const employeeResourceAdoptionBatchRepository = new EmployeeResourceAdoptionBatchRepository(c)
    const applyEmployeeResourceAdoptionBatch = new ApplyEmployeeResourceAdoptionBatch(c, {
      actor,
      now: context.var.companyClock?.() ?? new Date(),
      employeeResourceAdoptionBatchRepository,
    })
    const result = await applyEmployeeResourceAdoptionBatch.execute({
      ...body,
      commandId: context.req.valid("header")["idempotency-key"],
      observedOn: CalendarDateValue.restore(body.observedOn),
      employees: body.employees.map((employee) => ({
        ...employee,
        corrections: employee.corrections?.map((resource) => ({
          ...resource,
          effectiveFrom: CalendarDateValue.restore(resource.effectiveFrom),
          effectiveTo:
            resource.effectiveTo === null ? null : CalendarDateValue.restore(resource.effectiveTo),
        })),
      })),
    })
    if (result instanceof CompanyOperationError) {
      throw toHttpException(result)
    }
    return context.json(
      z
        .object({
          employeeIds: z.array(z.string()),
          organizationRevision: z.number().int().positive(),
          replayed: z.boolean(),
        })
        .strict()
        .parse(result),
      200,
    )
  },
)
