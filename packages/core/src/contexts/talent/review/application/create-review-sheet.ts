import { ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import type { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import type { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import type { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import type { ReviewCommandValue } from "@open-base/core/talent/review/domain/values/review-command.value"
import type { ReviewSession } from "@open-base/core/talent/review/domain/values/review-session.value"

type Deps = Readonly<{
  reviewSheetRepository: ReviewSheetRepository
  cyclesRepository: ReviewCycleRepository
  reviewAccessAdapter: ReviewAccessAdapter
}>

type Props = Readonly<{
  id: string
  cycle_id: string
  goals: {
    id: string
    title: string
    success_criteria: string
    weight: number
    section_key?: string | undefined
  }[]
  command: ReviewCommandValue
  session: ReviewSession
}>

export class CreateReviewSheet {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}
  async execute(props: Props) {
    const access = await this.deps.reviewAccessAdapter.prepare(props.session, "review:write")

    if (access instanceof ApplicationError) {
      return access
    }

    const cycle = await this.deps.cyclesRepository.find(props.cycle_id)

    if (cycle instanceof ApplicationError) {
      return cycle
    }

    if (cycle === null) {
      return new NotFoundError("cycle_not_found")
    }

    const sheet = ReviewSheetEntity.create(
      {
        id: props.id,
        cycleId: props.cycle_id,
        goals: props.goals,
        evaluationPolicy: cycle.evaluationPolicy,
        ownerAccountId: props.session.actor.accountId,
        employeeId: props.session.actor.employeeId,
      },
      props.session.now().toISOString(),
    )

    if (sheet instanceof ApplicationError) {
      return sheet
    }

    return this.deps.reviewSheetRepository.save(
      props.session.actor.accountId,
      sheet,
      0,
      props.command,
      access.guards,
      async () => {
        const current = await this.deps.reviewSheetRepository.find(props.id)

        if (current instanceof ApplicationError) {
          return current
        }

        const read = await this.deps.reviewAccessAdapter.revealReplay(props.session, current)

        if (read instanceof ApplicationError) {
          return read
        }

        return [
          ...read.guards,
          this.deps.reviewSheetRepository.guard(read.sheet.id, read.sheet.revision),
        ]
      },
    )
  }
}
