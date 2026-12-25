import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { calendarInputSchema } from "@/api/http/company/calendar-input"
import { CompanyIdempotencyKeyRequiredError } from "@/api/http/company/errors"
import { ChangeCompanyCalendar } from "@open-base/core/company/calendar/application/change-company-calendar"
import { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"

const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization authenticated - 在籍する人なら権限なしに、休業日の暦を年の順に返す
export const GET = factory.createHandlers(zValidator("query", querySchema), async (c) => {
  const context = withRevisionAccess(c, await c.var.requireCompanyAccess())
  const companyCalendarRepository = new CompanyCalendarRepository(context)
  const query = c.req.valid("query")
  const data = await companyCalendarRepository.list(query)
  return c.json({
    data,
    next_offset: data.length === query.limit ? query.offset + query.limit : null,
  })
})

// @authorization permission - 在籍と組織を管理する権限を検査し、休業日の暦の版を足す
export const POST = factory.createHandlers(zValidator("json", calendarInputSchema), async (c) => {
  const command = c.req.valid("json")
  const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
  if (!key.success) {
    throw new CompanyIdempotencyKeyRequiredError()
  }
  const actor = await c.var.requireEmployedActor("org:manage")
  const context = withRevisionAccess(c, actor)
  const companyCalendarRepository = new CompanyCalendarRepository(context)
  const changeCompanyCalendar = new ChangeCompanyCalendar(context, { companyCalendarRepository })
  const result = await changeCompanyCalendar.execute({ ...command, key: key.data })
  if (result instanceof ApplicationError) {
    throw toHttpException(result)
  }
  return c.json(result)
})
