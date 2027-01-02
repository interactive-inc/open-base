import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { laborRateInputSchema } from "@/api/http/accounting/labor-rate-input"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { RecordLaborRate } from "@open-base/core/profitability/profitability/application/record-labor-rate"
import { LaborRateRepository } from "@open-base/core/profitability/profitability/infrastructure/repositories/labor-rate.repository"
import { AreKnownProjects } from "@open-base/core/delivery/project/interface/queries/are-known-projects"

const querySchema = catalogQuerySchema.safeExtend({
  project_id: z.uuid().lowercase().optional(),
})

// @authorization permission - 在籍と採算の参照権限を検査し、本人に見せない案件の単価を除いて、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("profitability:read")
    const query = c.req.valid("query")
    const laborRateRepository = new LaborRateRepository(withRevisionAccess(c, actor))
    const data = await laborRateRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と採算の変更と参照の権限を検査し、案件の単価では案件の参照権限と、本人が見られる案件かを保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", laborRateInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("profitability:write", "profitability:read")
    if (command.project_id !== null) {
      requireReadableFeature(c, actor, { key: "project", message: "project_reference_forbidden" })
    }
    const context = withRevisionAccess(c, actor)
    const laborRateRepository = new LaborRateRepository(context)
    const recordLaborRate = new RecordLaborRate(context, { laborRateRepository })
    const result = await recordLaborRate.execute({
      ...command,
      key: key.data,
      isProjectKnown:
        command.project_id === null ||
        (await new AreKnownProjects(context).execute({ ids: [command.project_id] })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
