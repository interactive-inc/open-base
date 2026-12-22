import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { FacilityGuards } from "@/api/http/asset/facility-guards"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreWorkforceId } from "@open-base/core/company/kernel/lib/workforce-id"
import { RecordAsset } from "@open-base/core/asset/equipment/application/record-asset"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { assetInputSchema } from "@/api/http/asset/asset-input"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と備品台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("equipment:read")

    const context = withRevisionAccess(c, actor)
    const repository = new AssetRepository(context)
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
  zValidator("json", assetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("equipment:write", "equipment:read")

    const facilities = new FacilityGuards(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const repository = new AssetRepository(context)
    const recordAsset = new RecordAsset(context, {
      assetRepository: repository,
      isActive: async (id) => {
        const openCompanyEmployeeDirectory = new OpenCompanyEmployeeDirectory(c)
        const recipient = await openCompanyEmployeeDirectory.findById(
          restoreWorkforceId("employee", id),
        )
        if (recipient instanceof Error) {
          throw new HTTPException(503, { message: "employee_directory_unavailable" })
        }
        return recipient?.employment?.status === "ACTIVE"
      },
      unbooked: facilities.unbooked,
    })
    const result = await recordAsset.execute({
      ...command,
      key: key.data,
      employeeId: actor.employeeId,
      now: actor.now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
