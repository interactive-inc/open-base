import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadOrderLineAmounts } from "@open-base/core/sales/order/interface/queries/read-order-line-amounts"
import { ReadProjectPurchaseTotals } from "@open-base/core/procurement/purchase/interface/queries/read-project-purchase-totals"
import { ReadProjectEfforts } from "@open-base/core/delivery/project/interface/queries/read-project-efforts"
import { ReadVisibleProjects } from "@open-base/core/delivery/project/interface/queries/read-visible-projects"
import { ReadProjectExpenseTotals } from "@open-base/core/expense/expense/interface/queries/read-project-expense-totals"
import { ReadProjectPostedTotals } from "@open-base/core/ledger/journal/interface/queries/read-project-posted-totals"
import { ReadProjectBilledInvoices } from "@open-base/core/billing/billing/interface/queries/read-project-billed-invoices"
import { ReadBasisInvoices } from "@open-base/core/billing/invoice/interface/queries/read-basis-invoices"
import { ReadBasisRevenues } from "@open-base/core/billing/revenue/interface/queries/read-basis-revenues"
import { ProjectProfitService } from "@open-base/core/profitability/profitability/domain/services/project-profit.service"
import { LaborRateRepository } from "@open-base/core/profitability/profitability/infrastructure/repositories/labor-rate.repository"

type Props = Readonly<{
  id?: string | undefined
  status?: "planned" | "active" | "completed" | "cancelled" | undefined
  offset: number
  limit: number
}>

/**
 * 本人が見られる案件の採算を、識別子の順に返す。受注、購買、経費、工数、売上の計上、交付した請求書の合計だけを読み、どの記録かは返さない。
 * 計上した仕訳の収益と費用は、同じ取引を二度数えないように別に返す。読んだ案件と単価の識別子と版を監査に残す。
 */
export class ReadProjectProfits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const projects = await new ReadVisibleProjects(this.c).execute(props)
    const projectIds = projects.map((project) => project.id)
    const orderIds = projects.flatMap((project) => project.order_id ?? [])

    const facts = await Promise.all([
      new ReadOrderLineAmounts(this.c).execute({ orderIds }),
      new ReadBasisRevenues(this.c).execute({ projectIds, orderIds }),
      new ReadProjectPurchaseTotals(this.c).execute({ projectIds }),
      new ReadProjectExpenseTotals(this.c).execute({ projectIds }),
      new ReadProjectEfforts(this.c).execute({ projectIds }),
      new ReadProjectPostedTotals(this.c).execute({ projectIds }),
      new LaborRateRepository(this.c).findActive(projectIds),
      new ReadProjectBilledInvoices(this.c).execute({ projectIds }),
    ])

    const orderLines = facts[0]
    const revenues = facts[1]
    const purchases = facts[2]
    const expenses = facts[3]
    const efforts = facts[4]
    const posted = facts[5]
    const rates = facts[6]
    const invoices = await new ReadBasisInvoices(this.c).execute({ planned: facts[7], orderIds })

    await this.c.var.revisions.access.disclose(
      "project_profit",
      projects.map((project) => ({ id: project.id, revision: project.revision })),
    )

    await this.c.var.revisions.access.disclose(
      "labor_rate",
      rates.map((rate) => ({ id: rate.id, revision: rate.revision })),
    )

    return projects.map((project) => {
      const entries = posted.find((total) => total.project_id === project.id)

      return {
        project_id: project.id,
        name: project.name,
        status: project.status,
        currency: "JPY" as const,
        ...new ProjectProfitService().calculate({
          project,
          orderLine:
            orderLines.find(
              (line) =>
                line.order_id === project.order_id &&
                line.line_no === project.line_number &&
                line.status === "confirmed",
            ) ?? null,
          revenues: revenues.filter((item) =>
            item.basis_type === "project"
              ? item.basis_id === project.id
              : item.basis_id === project.order_id && item.line_number === project.line_number,
          ),
          invoices: invoices.filter((item) =>
            item.basis_type === "project"
              ? item.basis_id === project.id
              : item.basis_id === project.order_id && item.line_number === project.line_number,
          ),
          purchases: purchases.filter((total) => total.project_id === project.id),
          expenses: expenses.find((total) => total.project_id === project.id) ?? null,
          efforts: efforts.filter((effort) => effort.project_id === project.id),
          rates,
        }),
        posted: {
          revenue_minor: entries?.revenue_minor ?? 0,
          expense_minor: entries?.expense_minor ?? 0,
        },
      }
    })
  }
}
