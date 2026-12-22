import { ApplicationError } from "@open-base/core/lib/errors"
import type { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import type { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import type { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"
import type { ReviewCommand } from "@open-base/core/talent/review/lib/review-command"
import type { ReviewSession } from "@open-base/core/talent/review/lib/review-session"

type Deps = Readonly<{
  reviewCycleRepository: ReviewCycleRepository
  reviewAccessAdapter: ReviewAccessAdapter
  reviewWorkflowAdapter: ReviewWorkflowAdapter
}>

type Props = Readonly<{
  id: string
  name: string
  starts_on: string
  ends_on: string
  goal_workflow: unknown
  evaluation_workflow: unknown
  evaluation_policy?: unknown

  command: ReviewCommand
  session: ReviewSession
}>

export class CreateReviewCycle {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}
  async execute(props: Props) {
    const access = await this.deps.reviewAccessAdapter.prepare(props.session, "review:manage")

    if (access instanceof ApplicationError) {
      return access
    }

    const cycle = ReviewCycleEntity.create({
      id: props.id,
      name: props.name,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      evaluation_policy: props.evaluation_policy,
      goals_procedure_key: `review_${props.id.replaceAll("-", "")}_goals`,
      evaluation_procedure_key: `review_${props.id.replaceAll("-", "")}_evaluation`,
      created_by_account_id: props.session.actor.accountId,
      created_at: props.session.now().toISOString(),
    })

    if (cycle instanceof ApplicationError) {
      return cycle
    }

    const procedures = this.deps.reviewWorkflowAdapter.prepareCycle(props.session, cycle, {
      goals: props.goal_workflow,
      evaluation: props.evaluation_workflow,
    })

    if (procedures instanceof ApplicationError) {
      return procedures
    }

    return this.deps.reviewCycleRepository.save(
      props.session.actor.accountId,
      cycle,
      props.command,
      procedures,
      access.guards,
    )
  }
}
