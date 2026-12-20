import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import { isDeletableBudget } from "@open-base/core/accounting/budget/domain/entities/budget.entity"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

type Context = Readonly<{ budgets: Pick<BudgetRepository, "find" | "delete"> }>

/**
 * 一度も確定していない予算を全ての版ごと消す。下書きと取り消した下書きは危険度の低い記録として消せる。確定の版が一つでも
 * ある予算は、確定と補正の記録を残すため消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い予算として
 * 返す。下書きを承認に回していた申請はSystemに残り、消した予算を確定には使えない。
 */
export async function deleteBudget(c: Context, input: CatalogDeletionCommand) {
  const command = catalogDeletionCommandSchema.parse(input)
  const found = await c.budgets.find(command.id, undefined)
  if (!found) return "budget_unavailable"
  if (!isDeletableBudget(found.latest.snapshot)) return "budget_confirmed_retained"
  if (found.latest.revision !== command.expected_revision) return "budget_revision_conflict"
  const result = await c.budgets.delete(command)
  if (result === "catalog_record_unavailable") return "budget_unavailable"
  if (result === "catalog_record_referenced") return "budget_confirmed_retained"
  if (typeof result === "string") return "budget_revision_conflict"
  return result
}
