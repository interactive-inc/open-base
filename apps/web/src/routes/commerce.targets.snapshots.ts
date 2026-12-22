import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { resolveTargetOutlookReader } from "@/api/http/commerce/resolve-target-outlook-reader"
import { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetSnapshotInputSchema } from "@/api/http/commerce/target-input"
import { TakeTargetSnapshot } from "@open-base/core/commerce/target/application/outlook/take-target-snapshot"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

const querySchema = catalogQuerySchema.safeExtend({ target_id: z.uuid().lowercase().optional() })

// @authorization permission - 在籍と営業目標の参照権限を検査し、閲覧の範囲に入る目標の見込みの写しだけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const targetSnapshotRepository = new TargetSnapshotRepository(context)
    const data = await targetSnapshotRepository.list(query, actor.employeeId)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、営業目標の変更権限、商談と受注の参照権限を検査し、目標を管理できる人に限り、読んだ目標、確度、商談、受注の版を指す写しを一度だけ記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetSnapshotInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("target:write", "target:read")
    const reader = resolveTargetOutlookReader(c, actor)
    const context = withRevisionAccess(c, actor)
    const targetRepository = new TargetRepository(context)
    const targetProbabilityRepository = new TargetProbabilityRepository(context)
    const targetSnapshotRepository = new TargetSnapshotRepository(context)
    const takeTargetSnapshot = new TakeTargetSnapshot(context, {
      targetRepository,
      targetProbabilityRepository,
      targetSnapshotRepository,
      targetSalesAdapter: new TargetSalesAdapter(context),
    })
    const result = await takeTargetSnapshot.execute({ ...command, key: key.data, ...reader })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
