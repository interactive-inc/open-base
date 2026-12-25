import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { DeleteCompanyCalendar } from "@open-base/core/company/calendar/application/delete-company-calendar"
import { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"

const params = z.strictObject({ calendar: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と組織を管理する権限を検査し、読んだ最新の版で休業日の暦を全ての版ごと消す
export const DELETE = factory.createHandlers(
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("org:manage")
    const context = withRevisionAccess(c, actor)
    const companyCalendarRepository = new CompanyCalendarRepository(context)
    const deleteCompanyCalendar = new DeleteCompanyCalendar(context, { companyCalendarRepository })
    const result = await deleteCompanyCalendar.execute({
      id: c.req.valid("param").calendar,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
