import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareLicenseActor } from "@/api/http/prepare-license-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { licenseCommandSchema } from "@open-base/core/asset/license/domain/license-command"
import { saveLicense } from "@open-base/core/asset/license/application/save-license"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍とソフトウェアの契約の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator(
    "query",
    catalogQuerySchema
      .safeExtend({ renews_by: z.iso.date().optional() })
      .refine((query) => !query.history || query.renews_by === undefined),
  ),
  async (c) => {
    const actor = await prepareLicenseActor(c, "license:read")
    const query = c.req.valid("query")
    const rows = await new LicenseRepository(actor).list(query)
    const assigned = await new LicenseAssignmentRepository(actor).countActive(
      query.history ? [] : rows.map((row) => row.id),
    )
    /** 割当の数は今の数なので、過去の版には付けない。 */
    const data = rows.map((row) => ({
      ...row,
      assigned: query.history ? null : (assigned.get(row.id) ?? 0),
    }))
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍とソフトウェアの契約の変更権限を検査し、担当者の在籍と、参照する契約の版を契約の参照権限で同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", licenseCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareLicenseActor(c, "license:write")
    const result = await saveLicense(
      {
        licenses: new LicenseRepository(actor),
        assignments: new LicenseAssignmentRepository(actor),
      },
      command,
      key.data,
      actor.license,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
