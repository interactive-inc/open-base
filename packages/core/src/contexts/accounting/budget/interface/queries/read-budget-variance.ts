import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type BudgetJournalFacts,
  CompareBudgetActualsService,
} from "@open-base/core/accounting/budget/domain/services/compare-budget-actuals.service"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"

/** 計上済みの仕訳を科目・月別に集計し、月の締め状況とともに取得する。 */
export type ReadBudgetActuals = (
  input: Readonly<{ accountIds: readonly string[]; months: readonly string[] }>,
) => Promise<BudgetJournalFacts>

type Props = Readonly<{ id: string; revision: number | undefined; asOf: string }>

/**
 * 確定した予算の版と、締めた月の計上した仕訳の実績を比べる。版を省くと最後に確定した版を使う。補正の下書きは
 * 比べない。会社全体でない予算と確定していない版は、仕訳を読む前に拒否する。保存はしない。
 */
export class ReadBudgetVariance {
  constructor(
    c: Context,
    private readonly readActuals: ReadBudgetActuals,
    private readonly budgetRepository: BudgetRepository = new BudgetRepository(c),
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

    const journal = await this.readActuals({
      accountIds: [...new Set(snapshot.lines.map((line) => line.account_id))],
      months: budgetMonthRules.list(snapshot.fiscal_year),
    })

    return new CompareBudgetActualsService().compareBudgetActuals({
      budget: chosen,
      journal,
      asOf: props.asOf,
    })
  }
}
