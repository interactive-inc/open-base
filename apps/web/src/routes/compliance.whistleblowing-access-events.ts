import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareWhistleblowingHandler } from "@/api/http/prepare-whistleblowing-actor"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"

const factory = createFactory<HonoEnv>()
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
    const handler = await prepareWhistleblowingHandler(c, "audit_read", query.report ?? null)
    const data = await new WhistleblowingAccessEventRepository(handler).list(
      { reportId: query.report, offset: query.offset, limit: query.limit },
      handler,
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
