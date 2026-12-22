import type { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import type { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import type { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ReviewSheetEntity,
  type ReviewGoal,
} from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"
import type {
  ReviewCommand,
  ReviewSession,
} from "@open-base/core/talent/review/interface/ports/review-context"

type Deps = Readonly<{
  reviewSheetRepository: ReviewSheetRepository
  cyclesRepository: ReviewCycleRepository
  reviewAccessAdapter: ReviewAccessAdapter
  session: ReviewSession
}>

type Props = Readonly<{ id: string; cycle_id: string; goals: ReviewGoal[]; command: ReviewCommand }>

export class CreateReviewSheet {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}
  async execute(props: Props) {
    const access = await this.deps.reviewAccessAdapter.prepare(this.deps.session, "review:write")
    const cycle = await this.deps.cyclesRepository.find(props.cycle_id)
    if (cycle === null) throw new ReviewError(404, "cycle_not_found")
    const sheet = ReviewSheetEntity.create(
      {
        id: props.id,
        cycle_id: props.cycle_id,
        goals: props.goals,
        evaluation_policy: cycle.evaluationPolicy,
        owner_account_id: this.deps.session.actor.accountId,
        employee_id: this.deps.session.actor.employeeId,
      },
      this.deps.session.now().toISOString(),
    )
    return this.deps.reviewSheetRepository.save(
      this.deps.session.actor.accountId,
      sheet,
      0,
      props.command,
      access.guards,
      async () => {
        const current = await this.deps.reviewSheetRepository.find(props.id)
        const read = await this.deps.reviewAccessAdapter.revealReplay(this.deps.session, current)
        return [
          ...read.guards,
          this.deps.reviewSheetRepository.guard(read.sheet.id, read.sheet.revision),
        ]
      },
    )
  }
}
