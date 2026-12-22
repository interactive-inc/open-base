import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { TargetReferences } from "@/api/http/commerce/target-references"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { targetInputSchema } from "@open-base/core/commerce/target/interface/target-input"
import { RecordTarget } from "@open-base/core/commerce/target/application/record-target"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"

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
    const actor = await c.var.requireEmployedActor("target:read")
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const targetRepository = new TargetRepository(context)
    const data = await targetRepository.list(query, actor.employeeId)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と営業目標の変更権限を検査し、変更は登録した人か今の責任者に限り、対象の組織か担当者、責任者、閲覧者の今日の状態と、結び付ける会社目標の閲覧を同じバッチで照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", targetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("target:write", "target:read")
    const references = new TargetReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const targetRepository = new TargetRepository(context)
    const recordTarget = new RecordTarget(context, {
      targetRepository,
      ...references.target,
    })
    const result = await recordTarget.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) throw toHttpException(result)
    return c.json(result)
  },
)
