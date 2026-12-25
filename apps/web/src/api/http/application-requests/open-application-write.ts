import { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Variables } from "@/bindings"

/** 申請者として申請へ書く実行環境を用意する。誰がどの申請を変えられるかは、ユースケースが決める。 */
export async function openApplicationWrite(
  c: Context & { readonly var: Pick<Variables, "requireCompanyAccess"> },
) {
  const company = withRevisionAccess(c, await c.var.requireCompanyAccess())

  return { company, deps: { applications: new ApplicationWorkflowAdapter(company) } }
}
