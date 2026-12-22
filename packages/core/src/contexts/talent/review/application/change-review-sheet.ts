import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import type { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import type { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  ReviewCommand,
  ReviewSession,
} from "@open-base/core/talent/review/interface/ports/review-context"

type Deps = Readonly<{
  reviewSheetRepository: ReviewSheetRepository
  reviewWorkflowAdapter: ReviewWorkflowAdapter
  reviewAccessAdapter: ReviewAccessAdapter
  session: ReviewSession
}>

type Props = Readonly<
  (
    | {
        operation: "revise_goals"
        goals: {
          id: string
          title: string
          success_criteria: string
          weight: number
          section_key?: string | undefined
        }[]
        expected_revision: number
        reason: string
      }
    | {
        operation: "self_evaluate"
        assessments: { goal_id: string; score: number; comment: string; actual: string }[]
        expected_revision: number
        reason: string
      }
    | { operation: "reopen_goals"; expected_revision: number; reason: string }
    | { operation: "submit_goals"; expected_revision: number; reason: string }
    | { operation: "submit_evaluation"; expected_revision: number; reason: string }
    | { operation: "cancel"; expected_revision: number; reason: string }
    | {
        operation: "decide"
        action: "approve" | "reject" | "return"
        target: {
          proposal_version: number
          proposal_digest: string
          task_key: string
          task_round: number
        }
        expected_revision: number
        reason: string
        assessments?: { goal_id: string; score: number; comment: string }[] | undefined
      }
  ) & {
    id: string
    command: ReviewCommand
  }
>

/** 業務の状態遷移を検証し、承認時のtransactionをSystemへの接続portへ渡す。 */
export class ChangeReviewSheet {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}
  async execute(props: Props) {
    const sheet = await this.deps.reviewSheetRepository.find(props.id)

    if (sheet instanceof ApplicationError) {
      return sheet
    }

    if (sheet === null) {
      return new NotFoundError("sheet_not_found")
    }

    const access = await this.deps.reviewAccessAdapter.prepare(
      this.deps.session,
      props.operation === "decide" ? "review:decide" : "review:write",
    )

    if (access instanceof ApplicationError) {
      return access
    }

    if (
      props.operation !== "decide" &&
      sheet.ownerAccountId !== this.deps.session.actor.accountId
    ) {
      return new ForbiddenError("sheet_owner_required")
    }

    const replay = await this.deps.reviewSheetRepository.replay(
      this.deps.session.actor.accountId,
      props.command,
    )

    if (replay instanceof ApplicationError) {
      return replay
    }

    if (replay !== null) {
      const read = await this.deps.reviewAccessAdapter.revealReplay(this.deps.session, sheet)

      if (read instanceof ApplicationError) {
        return read
      }

      const changed = await this.deps.reviewSheetRepository.verify([
        ...read.guards,
        this.deps.reviewSheetRepository.guard(sheet.id, sheet.revision),
      ])

      return changed ?? replay
    }

    if (sheet.revision !== props.expected_revision) {
      return new ConflictError("review_revision_conflict")
    }

    const reveal = async () => {
      const current = await this.deps.reviewSheetRepository.find(props.id)

      if (current instanceof ApplicationError) {
        return current
      }

      const read = await this.deps.reviewAccessAdapter.revealReplay(this.deps.session, current)

      if (read instanceof ApplicationError) {
        return read
      }

      return [
        ...read.guards,
        this.deps.reviewSheetRepository.guard(read.sheet.id, read.sheet.revision),
      ]
    }

    const at = this.deps.session.now().toISOString()

    switch (props.operation) {
      case "revise_goals": {
        const next = sheet.reviseGoals(props.goals, at)

        if (next instanceof ApplicationError) {
          return next
        }

        return this.deps.reviewSheetRepository.save(
          this.deps.session.actor.accountId,
          next,
          props.expected_revision,
          props.command,
          access.guards,
          reveal,
        )
      }
      case "reopen_goals": {
        const next = sheet.reopenGoals(at)

        if (next instanceof ApplicationError) {
          return next
        }

        return this.deps.reviewSheetRepository.save(
          this.deps.session.actor.accountId,
          next,
          props.expected_revision,
          props.command,
          access.guards,
          reveal,
        )
      }
      case "self_evaluate": {
        const next = sheet.selfEvaluate(props.assessments, at)

        if (next instanceof ApplicationError) {
          return next
        }

        return this.deps.reviewSheetRepository.save(
          this.deps.session.actor.accountId,
          next,
          props.expected_revision,
          props.command,
          access.guards,
          reveal,
        )
      }
      case "submit_goals":
        return this.deps.reviewWorkflowAdapter.submit(
          this.deps.session,
          sheet,
          "goals",
          props.command,
          access.guards,
        )
      case "submit_evaluation":
        return this.deps.reviewWorkflowAdapter.submit(
          this.deps.session,
          sheet,
          "evaluation",
          props.command,
          access.guards,
        )
      case "decide":
        return this.deps.reviewWorkflowAdapter.decide(
          this.deps.session,
          sheet,
          omitKeys(props, ["id", "command"]),
          props.command,
          access.guards,
        )
      case "cancel":
        return this.deps.reviewWorkflowAdapter.cancel(
          this.deps.session,
          sheet,
          props.command,
          access.guards,
        )
    }
  }
}
