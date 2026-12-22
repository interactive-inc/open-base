import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"

const querySchema = z.strictObject({
  report: z.uuid().lowercase().optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ種類の通報への読み書きと拒否の監査を識別子と版だけで返し、読んだことも同じ監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = await requireWhistleblowingHandler(c, "audit_read", query.report ?? null)
    const context = withRevisionAccess(c, actor)
    const whistleblowingAccessEventRepository = new WhistleblowingAccessEventRepository(context)
    const data = await whistleblowingAccessEventRepository.list(
      { reportId: query.report, offset: query.offset, limit: query.limit },
      actor.handler,
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
