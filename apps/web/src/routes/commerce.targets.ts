import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareTargetActor } from "@/api/http/prepare-target-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetCommandSchema } from "@open-base/core/commerce/target/domain/target-command"
import { saveTarget } from "@open-base/core/commerce/target/application/save-target"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  scope: z.enum(["company", "organization", "employee"]).optional(),
  organization_id: z.uuid().lowercase().optional(),
  employee_id: z.uuid().lowercase().optional(),
  active_on: z.iso.date().optional(),
})

// @authorization permission - 在籍と営業目標の参照権限を検査し、登録した人、責任者、明示した閲覧者、担当者の目標の本人の目標だけを返し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareTargetActor(c, "target:read")
    const query = c.req.valid("query")
    const data = await new TargetRepository(actor).list(query, actor.employeeId)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と営業目標の変更権限を検査し、変更は登録した人か今の責任者に限り、対象の組織か担当者、責任者、閲覧者の今日の状態と、結び付ける会社目標の閲覧を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareTargetActor(c, "target:write")
    const result = await saveTarget(
      { targets: new TargetRepository(actor) },
      command,
      key.data,
      actor.target,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
