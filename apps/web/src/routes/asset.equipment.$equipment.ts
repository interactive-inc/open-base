import { CheckEquipmentRelease } from "@open-base/core/accounting/fixed-asset/interface/queries/check-equipment-release"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IsFacilityReferencedByBookings } from "@open-base/core/asset/booking/interface/queries/is-facility-referenced-by-bookings"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteAsset } from "@open-base/core/asset/equipment/application/delete-asset"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"

const params = z.strictObject({ equipment: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と備品台帳の変更権限を検査し、備品か施設を読んだ最新の版で全ての版ごと消す。予約か固定資産のどれかの版が指しているか、ファイルが付いていれば断る
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("equipment:write", "equipment:read")

    const context = withRevisionAccess(c, actor)
    const { equipment: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const assetRepository = new AssetRepository(context)
    const deleteAsset = new DeleteAsset(context, {
      assetRepository,
    })
    const checkEquipmentRelease = new CheckEquipmentRelease(context)
    const release = await checkEquipmentRelease.execute({ id })
    const proof = await new IsFacilityReferencedByBookings(context).execute({ facilityId: id })
    const result = await deleteAsset.execute({
      bookingGuard: proof.guard,
      fixedAssetGuard: release.guard,
      id,
      expected_revision,
      isReferenced:
        release.referenced ||
        proof.referenced ||
        (await new IsReferencedByFiles(context).execute({ type: "equipment", id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
