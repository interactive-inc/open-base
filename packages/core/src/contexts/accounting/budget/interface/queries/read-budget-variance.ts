import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadPostedAccountTotals } from "@open-base/core/accounting/journal/interface/queries/read-posted-account-totals"
import { CompareBudgetActualsService } from "@open-base/core/accounting/budget/domain/services/compare-budget-actuals.service"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"

type Props = Readonly<{ id: string; revision: number | undefined; asOf: string }>

/**
 * 確定した予算の版と、締めた月の計上した仕訳の実績を比べる。版を省くと最後に確定した版を使う。補正の下書きは
 * 比べない。会社全体でない予算と確定していない版は、仕訳を読む前に拒否する。保存はしない。
 */
export class ReadBudgetVariance {
  constructor(
    c: Context,
    private readonly budgetRepository: BudgetRepository = new BudgetRepository(c),
    private readonly readPostedAccountTotals: ReadPostedAccountTotals = new ReadPostedAccountTotals(
      c,
    ),
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const found = await this.budgetRepository.find(props.id, props.revision)

    if (!found) {
      return new NotFoundError("budget_unavailable")
    }

    const chosen = found.chosen

    if (!chosen || chosen.snapshot.confirmation?.revision !== chosen.revision) {
      return new ConflictError("budget_not_confirmed")
    }

    const snapshot = chosen.snapshot

    if (snapshot.scope.kind !== "company") {
      return new ConflictError("budget_actuals_unattributed")
    }

    const journal = await this.readPostedAccountTotals.execute({
      accountIds: [...new Set(snapshot.lines.map((line) => line.account_id))],
      months: budgetMonthRules.list(snapshot.fiscal_year),
    })

    if (journal instanceof ApplicationError) {
      return journal
    }

    return new CompareBudgetActualsService().compareBudgetActuals({
      budget: chosen,
      journal,
      asOf: props.asOf,
    })
  }
}
