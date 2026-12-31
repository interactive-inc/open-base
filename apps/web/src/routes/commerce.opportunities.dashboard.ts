import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { toHttpException } from "@/lib/to-http-exception"
import { ReadOpportunityAggregate } from "@open-base/core/commerce/opportunity/interface/queries/read-opportunity-aggregate"
import { OpportunityReportRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-report.repository"
import { reportSelection } from "@/api/http/commerce/report-selection"

// @authorization permission - 在籍と商談の閲覧権限を実行時にも検査し、本人の条件に限る
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", reportSelection),
  async (c) => {
    const actor = await c.var.requireEmployedActor("opportunity:read")
    const query = c.req.valid("query")
    const context = withRevisionAccess(c, actor)
    const repository = new OpportunityReportRepository(context)
    const reports = await repository.list(
      "id" in query
        ? { ...query, history: !!query.revision, offset: 0, limit: 1 }
        : { ...query, history: false, limit: 9 },
    )
    const page = reports.slice(0, 8)
    const rows = await new ReadOpportunityAggregate(context).execute(
      page.map((report) => report.conditions),
    )
    if (rows instanceof Error) {
      throw toHttpException(rows)
    }
    return c.json({
      data: page.map((report, index) => ({ report, groups: rows[index] })),
      next_offset: "offset" in query && reports.length > 8 ? query.offset + 8 : null,
    })
  },
)
