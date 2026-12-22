import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"

type Deps = Readonly<{
  budgetRepository: BudgetRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 一度も確定していない予算を全ての版ごと消す。下書きと取り消した下書きは危険度の低い記録として消せる。確定の版が一つでも
 * ある予算は、確定と補正の記録を残すため消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い予算として
 * 返す。下書きを承認に回していた申請はSystemに残り、消した予算を確定には使えない。
 */
export class DeleteBudget {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)
    const found = await this.deps.budgetRepository.find(command.id, undefined)

    if (!found) {
      return new NotFoundError("budget_unavailable")
    }

    if (!BudgetEntity.isDeletable(found.latest.snapshot)) {
      return new ConflictError("budget_confirmed_retained")
    }

    if (found.latest.revision !== command.expected_revision) {
      return new ConflictError("budget_revision_conflict")
    }

    const result = await this.deps.budgetRepository.delete(command)

    if (result instanceof NotFoundError) {
      return new NotFoundError("budget_unavailable", undefined, { cause: result })
    }

    if (result instanceof ConflictError && result.code === "catalog_record_referenced") {
      return new ConflictError("budget_confirmed_retained", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("budget_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
