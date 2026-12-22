import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteTarget } from "@open-base/core/commerce/target/application/delete-target"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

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
    const actor = await c.var.requireEmployedActor("target:write", "target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const targetRepository = new TargetRepository(context)
    const targetSnapshotRepository = new TargetSnapshotRepository(context)
    const deleteTarget = new DeleteTarget(context, {
      targetRepository,
      targetSnapshotRepository,
    })
    const result = await deleteTarget.execute({
      id: c.req.valid("param").target,
      ...c.req.valid("query"),
      employeeId: actor.employeeId,
    })
    if (typeof result === "string")
      throw new HTTPException(/_(not_found|unavailable)$/.test(result) ? 404 : 409, {
        message: result,
      })
    return c.json(result)
  },
)
