import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireHealthHandler } from "@/api/http/safety/require-health-handler"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"

const querySchema = z.strictObject({
  employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけに、受け持つ範囲の読み書きと拒否の記録を識別子と版だけで返し、読んだことも同じ表に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await requireHealthHandler(c, "audit_read")
    const context = withRevisionAccess(c, actor)
    const healthAccessEventRepository = new HealthAccessEventRepository(context)
    const query = c.req.valid("query")
    const data = await healthAccessEventRepository.list(
      { subjectEmployeeId: query.employee_id, offset: query.offset, limit: query.limit },
      actor.scopes,
    )
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
