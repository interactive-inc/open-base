import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTargetActor } from "@/api/http/prepare-target-actor"
import { deleteTarget } from "@open-base/core/commerce/target/application/delete-target"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ target: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と営業目標の変更権限を検査し、登録した人か今の責任者だけが、読んだ最新の版で目標を全ての版ごと見込みの写しと一緒に消す。版を削除と同じバッチで照合し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareTargetActor(c, "target:write")
    const result = await deleteTarget(
      { targets: new TargetRepository(actor), snapshots: new TargetSnapshotRepository(actor) },
      { id: c.req.valid("param").target, ...c.req.valid("query") },
      actor.employeeId,
    )
    if (typeof result === "string")
      throw new HTTPException(/_(not_found|unavailable)$/.test(result) ? 404 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
