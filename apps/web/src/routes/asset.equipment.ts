import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { saveAsset } from "@open-base/core/asset/equipment/application/save-asset"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAssetActor } from "@/api/http/prepare-asset-actor"
import { assetCommandSchema } from "@open-base/core/asset/equipment/domain/asset-command"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と備品台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareAssetActor(c, "equipment:read")
    const repository = new AssetRepository(actor)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と備品台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", assetCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareAssetActor(c, "equipment:write")
    const repository = new AssetRepository(actor)
    const result = await saveAsset(
      repository,
      command,
      key.data,
      actor.employeeId,
      actor.now,
      async (id) => {
        const recipient = await openCompanyEmployeeDirectory(c).findById(
          restoreWorkforceId("employee", id),
        )
        if (recipient instanceof Error)
          throw new HTTPException(503, { message: "employee_directory_unavailable" })
        return recipient?.employment?.status === "ACTIVE"
      },
      actor.unbooked,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
