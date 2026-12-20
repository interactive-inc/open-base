import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareLicenseActor } from "@/api/http/prepare-license-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { isCalendarDate } from "@open-base/core/company/kernel/domain/definitions/is-calendar-date.definition"
import { licenseAssignmentCommandSchema } from "@open-base/core/asset/license/domain/license-command"
import { saveLicenseAssignment } from "@open-base/core/asset/license/application/save-license-assignment"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema
  .safeExtend({
    license_id: z.uuid().lowercase().optional(),
    employee_id: z.uuid().lowercase().optional(),
    active: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    as_of: z.iso.date().optional(),
  })
  .refine((query) => !query.history || query.as_of === undefined)

// @authorization permission - 在籍とソフトウェアの契約の参照権限を検査し、回収していない割当に指定の日の在籍の有無だけを付け、休職と退職を区別せず、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareLicenseActor(c, "license:read")
    const query = c.req.valid("query")
    const asOf = query.as_of ?? actor.today
    if (!isCalendarDate(asOf)) throw new HTTPException(400, { message: "invalid_as_of" })
    const rows = await new LicenseAssignmentRepository(actor).list(query)
    const held = query.history ? [] : rows.filter((row) => row.revoked_on === null)
    const employment = await actor.employment(
      held.map((row) => row.employee_id),
      asOf,
    )
    const data = rows.map((row) => ({
      ...row,
      holder_employment: query.history ? null : (employment.get(row.employee_id) ?? null),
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
  zValidator("json", licenseAssignmentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareLicenseActor(c, "license:write")
    const result = await saveLicenseAssignment(
      new LicenseAssignmentRepository(actor),
      command,
      key.data,
      actor.assignment,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
