import { campaignInputSchema } from "@/api/http/marketing/campaign-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordCampaign } from "@open-base/core/marketing/campaign/application/record-campaign"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["planned", "active", "finished", "cancelled"]).optional(),
  channel: z.enum(["call", "email", "fax", "post", "event", "web", "other"]).optional(),
  owner_employee_id: z.string().trim().min(1).optional(),
  parent_id: z.uuid().lowercase().optional(),
  starts_from: z.iso.date().optional(),
  starts_until: z.iso.date().optional(),
})

// @authorization permission - 在籍とキャンペーンの参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("campaign:read")
    const campaignRepository = new CampaignRepository(withRevisionAccess(c, actor))
    const query = c.req.valid("query")
    const data = await campaignRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍とキャンペーンの変更権限を検査し、担当者の在籍を確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", campaignInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("campaign:write", "campaign:read")
    const context = withRevisionAccess(c, actor)
    const campaignRepository = new CampaignRepository(context)
    const recordCampaign = new RecordCampaign(context, { campaignRepository })
    const result = await recordCampaign.execute({
      ...command,
      key: key.data,
      isOwnerActive:
        command.owner_employee_id !== null &&
        (await c.var.employees.allActiveOn(
          [command.owner_employee_id],
          c.var.businessDateOf(actor.now.toISOString()),
        )),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
