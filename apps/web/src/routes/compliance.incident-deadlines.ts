import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { incidentCalendar } from "@/api/http/compliance/incident-calendar"
import { ListDueIncidentDeadlines } from "@open-base/core/compliance/incident/interface/queries/list-due-incident-deadlines"
import { IncidentDeadlinesValue } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"

const querySchema = z.strictObject({
  needs_assignment: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  within_days: z.coerce.number().int().min(0).max(90).default(3),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と事故の参照権限を検査し、対応中の事故のうち今日から指定の日数までに最後の日が来る未了の期限を、報告の要否の判定にかかわらず返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("incident:read")
    const calendar = incidentCalendar(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const until = IncidentDeadlinesValue.addDays({ day: calendar.today, days: query.within_days })
    const listDueIncidentDeadlines = new ListDueIncidentDeadlines(context)
    const result = await listDueIncidentDeadlines.execute({
      offset: query.offset,
      limit: query.limit,
      gdprApplies: calendar.gdprApplies,
      additionalClosedDates: calendar.additionalClosedDates,
      dateOf: calendar.dateOf,
      today: calendar.today,
      needsAssignment: !!query.needs_assignment,
      until,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
