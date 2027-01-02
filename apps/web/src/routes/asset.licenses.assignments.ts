import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { licenseAssignmentInputSchema } from "@/api/http/asset/license-assignment-input"
import { RecordLicenseAssignment } from "@open-base/core/asset/license/application/record-license-assignment"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

const querySchema = catalogQuerySchema
  .safeExtend({
    license_id: z.uuid().lowercase().optional(),
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    active: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    as_of: z.iso.date().optional(),
  })
  .refine((query) => !query.history || query.as_of === undefined)

// @authorization permission - 在籍とソフトウェアの契約の参照権限を検査し、回収していない割当に指定の日の在籍の有無だけを付け、休職と退職を区別しない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("license:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const asOf = query.as_of ?? today
    if (!CalendarDateValue.isValid(asOf)) {
      throw new HTTPException(400, { message: "invalid_as_of" })
    }
    const licenseAssignmentRepository = new LicenseAssignmentRepository(context)
    const rows = await licenseAssignmentRepository.list(query)
    const held = query.history ? [] : rows.filter((row) => row.revoked_on === null)
    const employment = await c.var.employees.activeOn(
      held.map((row) => row.employee_id),
      asOf,
    )
    const data = rows.map((row) => ({
      ...row,
      holder_employment:
        query.history || row.revoked_on !== null
          ? null
          : employment.has(row.employee_id)
            ? ("active" as const)
            : ("inactive" as const),
    }))
    return c.json({
      data,
      as_of: query.history ? null : asOf,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍とソフトウェアの契約の変更権限を検査し、割り当てる従業員の在籍を確かめ、席数と同じ従業員への重複は版の追記と同じ文で確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", licenseAssignmentInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("license:write", "license:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const licenseAssignmentRepository = new LicenseAssignmentRepository(context)
    const recordLicenseAssignment = new RecordLicenseAssignment(context, {
      licenseAssignmentRepository,
    })
    const result = await recordLicenseAssignment.execute({
      ...command,
      key: key.data,
      today,
      actorEmployeeId: actor.employeeId,
      isAssigneeActive: await c.var.employees.allActiveOn([command.employee_id], today),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
