import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { factory } from "@/api/http/factory"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadProjectProfits } from "@open-base/core/profitability/profitability/interface/queries/read-project-profits"

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  status: z.enum(["planned", "active", "completed", "cancelled"]).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と採算と案件の参照権限を検査し、本人が見られる案件だけを合計して、読んだ案件と単価の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("profitability:read", "project:read")
    const query = c.req.valid("query")
    const data = await new ReadProjectProfits(withRevisionAccess(c, actor)).execute(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
