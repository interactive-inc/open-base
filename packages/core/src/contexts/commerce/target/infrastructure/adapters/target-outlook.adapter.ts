import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  targetId: string
  /** 読むだけか、管理できる人の操作か。 */
  access: "view" | "manage"
  /** 読む人の従業員。 */
  employeeId: string
  /** 商談を読む時刻と、その会社の日付。 */
  asOf: string
  asOfDate: string
  /** その日付にある部署と、その親。組織の目標が、下の部署の商談も数えるために使う。 */
  organizationUnits: ReadonlyArray<Readonly<{ id: string; parentId: string | null }>>
}>

/**
 * 目標の最新の版と、期間の商談から見通しを組み立てる。商談は件数によらず全て読む。閲覧できない目標は、無い目標と区別しない。
 */
export class TargetOutlookAdapter {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const target = await new TargetRepository(this.c).latest(props.targetId)

    if (!target || !target.isVisibleTo(props.employeeId)) {
      return new NotFoundError("target_not_found")
    }

    if (target.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (props.access === "manage" && !target.isManagedBy(props.employeeId)) {
      return new ConflictError("target_manager_required")
    }

    const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
      target,
      asOf: props.asOf,
      asOfDate: props.asOfDate,
      opportunities: await new ReadForecastOpportunities(this.c).execute({
        range: { from: target.version.starts_on, to: target.version.ends_on },
        assignee: target.opportunityAssignee(props.organizationUnits),
      }),
    })

    if (outlook instanceof ApplicationError) {
      return outlook
    }

    return { target, outlook }
  }
}
