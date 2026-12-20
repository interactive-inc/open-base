import {
  compareBudgetActuals,
  type BudgetJournalFacts,
} from "@open-base/core/accounting/budget/domain/policies/compare-budget-actuals.policy"
import { budgetMonths } from "@open-base/core/accounting/budget/domain/values/budget-month.value"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

type Context = Readonly<{ budgets: Pick<BudgetRepository, "find"> }>

/** 合成側が仕訳と帳簿の公開操作から用意する。 */
export type BudgetVariancePreparation = Readonly<{
  /** 仕訳を読む時刻。 */
  asOf: string
  /** 科目と月の計上した仕訳の合計と、月を締めたかを一度に読む。参照の権限か機能が無ければ合成側が拒否する。 */
  readActuals: (
    input: Readonly<{ accountIds: readonly string[]; months: readonly string[] }>,
  ) => Promise<BudgetJournalFacts>
}>

/**
 * 確定した予算の版と、締めた月の計上した仕訳の実績を比べる。版を省くと最後に確定した版を使う。補正の下書きは
 * 比べない。会社全体でない予算と確定していない版は、仕訳を読む前に拒否する。保存はしない。
 */
export async function readBudgetVariance(
  c: Context,
  id: string,
  revision: number | undefined,
  preparation: BudgetVariancePreparation,
) {
  const found = await c.budgets.find(id, revision)
  if (!found) return "budget_unavailable" as const
  const { chosen } = found
  if (!chosen || chosen.snapshot.confirmation?.revision !== chosen.revision)
    return "budget_not_confirmed" as const
  const { snapshot } = chosen
  if (snapshot.scope.kind !== "company") return "budget_actuals_unattributed" as const
  const journal = await preparation.readActuals({
    accountIds: [...new Set(snapshot.lines.map((line) => line.account_id))],
    months: budgetMonths(snapshot.fiscal_year),
  })
  return compareBudgetActuals({ budget: chosen, journal, asOf: preparation.asOf })
}
