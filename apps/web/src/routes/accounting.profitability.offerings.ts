import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { businessPeriod } from "@/api/http/accounting/business-period"
import { factory } from "@/api/http/factory"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadOfferingProfits } from "@open-base/core/profitability/profitability/interface/queries/read-offering-profits"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    from: date,
    to: date,
    offset: z.coerce.number().int().min(0).default(0),
    /** 商品ごとに在庫の評価を読むので、一度の件数を絞る。 */
    limit: z.coerce.number().int().min(1).max(20).default(20),
  })
  .refine((query) => query.from <= query.to)

// @authorization permission - 在籍と採算の参照権限、商品の機能と参照権限を検査し、受注と出庫の合計だけを返して、読んだ商品の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("profitability:read")
    requireReadableFeature(c, actor, { key: "offering", message: "offering_reference_forbidden" })
    const query = c.req.valid("query")
    const data = await new ReadOfferingProfits(withRevisionAccess(c, actor)).execute({
      ...query,
      ...businessPeriod(c, query),
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
