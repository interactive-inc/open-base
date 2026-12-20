import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTargetActor } from "@/api/http/prepare-target-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetSnapshotCommandSchema } from "@open-base/core/commerce/target/domain/target-command"
import { takeTargetSnapshot } from "@open-base/core/commerce/target/application/outlook/take-target-snapshot"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({ target_id: z.uuid().lowercase().optional() })

// @authorization permission - 在籍と営業目標の参照権限を検査し、閲覧の範囲に入る目標の見込みの写しだけを返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareTargetActor(c, "target:read")
    const query = c.req.valid("query")
    const data = await new TargetSnapshotRepository(actor).list(query, actor.employeeId)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、営業目標の変更権限、商談と受注の参照権限を検査し、目標を管理できる人に限り、読んだ目標、確度、商談、受注の版が保存まで変わらないことを同じバッチで確かめて写しを一度だけ記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetSnapshotCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareTargetActor(c, "target:write")
    const result = await takeTargetSnapshot(
      {
        targets: new TargetRepository(actor),
        probabilities: new TargetProbabilityRepository(actor),
        snapshots: new TargetSnapshotRepository(actor),
      },
      command,
      key.data,
      actor.outlook,
    )
    if (typeof result === "string")
      throw new HTTPException(result === "target_unavailable" ? 404 : 409, { message: result })
    return c.json(result)
  },
)
