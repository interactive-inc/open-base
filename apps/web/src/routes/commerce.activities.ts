import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordActivity } from "@open-base/core/commerce/activity/application/record-activity"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { activityInputSchema } from "@/api/http/commerce/activity-input"
import { activityQuerySchema } from "@/api/http/commerce/activity-query"
import { areActivityReferencesKnown } from "@/api/http/commerce/are-activity-references-known"
import { ReadCancelledOpportunityIds } from "@open-base/core/commerce/opportunity/interface/queries/read-cancelled-opportunity-ids"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

// @authorization permission - 在籍と活動の参照権限を検査する。指す記録は種類と識別子だけを返し、名前は返さない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", activityQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("activity:read")
    const activityRepository = new ActivityRepository(withRevisionAccess(c, actor))
    const { reference, ...query } = c.req.valid("query")
    const data = await activityRepository.list({ ...query, references: reference })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と活動の参照と変更の権限を検査し、指す記録ごとにその台帳の参照権限も求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", activityInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("activity:write", "activity:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const activityRepository = new ActivityRepository(context)
    const recordActivity = new RecordActivity(context, {
      activityRepository,
    })
    const result = await recordActivity.execute({
      ...command,
      activity_on:
        command.starts_at === null
          ? command.activity_on
          : c.var.businessDateOf(new Date(command.starts_at).toISOString()),
      key: key.data,
      today,
      isOwnerActive:
        command.owner_employee_id !== null &&
        (await c.var.employees.allActiveOn([command.owner_employee_id], today)),
      areReferencesKnown: await areActivityReferencesKnown(c, actor, context, command.references),
      cancelledOpportunityIds: await new ReadCancelledOpportunityIds(context).execute({
        ids: command.references
          .filter((reference) => reference.type === "opportunity")
          .map((reference) => reference.id),
      }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
