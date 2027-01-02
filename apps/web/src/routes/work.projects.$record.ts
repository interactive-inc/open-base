import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsProjectReferencedByPlans } from "@open-base/core/delivery/plan/interface/queries/is-project-referenced-by-plans"
import { IsProjectReferencedByBillingPlans } from "@open-base/core/billing/billing/interface/queries/is-project-referenced-by-billing-plans"
import { IsProjectReferencedByRevenueSchedules } from "@open-base/core/billing/revenue/interface/queries/is-project-referenced-by-revenue-schedules"
import { IsProjectReferencedByPurchases } from "@open-base/core/procurement/purchase/interface/queries/is-project-referenced-by-purchases"
import { IsProjectReferencedByExpenses } from "@open-base/core/expense/expense/interface/queries/is-project-referenced-by-expenses"
import { IsProjectReferencedByJournals } from "@open-base/core/ledger/journal/interface/queries/is-project-referenced-by-journals"
import { IsProjectReferencedByLaborRates } from "@open-base/core/profitability/profitability/interface/queries/is-project-referenced-by-labor-rates"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteClientProject } from "@open-base/core/delivery/project/application/delete-client-project"
import { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"

/** 記録の種類。案件か工数。 */
const projectRecordKindSchema = z.enum(["project", "effort"])

const params = z.strictObject({ record: z.uuid().lowercase() })
const query = z.strictObject({
  kind: projectRecordKindSchema,
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と操作権限（案件は案件の管理、工数は工数の記録）を検査し、誰の工数でも、読んだ最新の版で全ての版ごと消す。工数、工程、作業報告、請求の予定、売上の計上、購買、経費、仕訳、時間単価が指す案件と、ファイルが付いた案件は断り、版を削除と同じバッチで照合する
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const { record: id } = c.req.valid("param")
    const { kind, expected_revision } = c.req.valid("query")
    const actor = await c.var.requireEmployedActor(
      kind === "effort" ? "project:record" : "project:write",
    )
    const context = withRevisionAccess(c, actor)
    const clientProjectRepository = new ClientProjectRepository(context)
    const deleteClientProject = new DeleteClientProject(context, { clientProjectRepository })
    const result = await deleteClientProject.execute({
      kind,
      id,
      expected_revision,
      isReferenced:
        (await new IsProjectReferencedByPlans(context).execute({ projectId: id })) ||
        (await new IsProjectReferencedByBillingPlans(context).execute({ projectId: id })) ||
        (await new IsProjectReferencedByRevenueSchedules(context).execute({ projectId: id })) ||
        (await new IsProjectReferencedByPurchases(context).execute({ projectId: id })) ||
        (await new IsProjectReferencedByExpenses(context).execute({ projectId: id })) ||
        (await new IsProjectReferencedByJournals(context).execute({ projectId: id })) ||
        (await new IsProjectReferencedByLaborRates(context).execute({ projectId: id })) ||
        (await new IsReferencedByFiles(context).execute({ type: "project", id })),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
