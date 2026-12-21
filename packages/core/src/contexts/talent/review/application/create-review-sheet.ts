import {
  ReviewSheetEntity,
  type ReviewGoal,
} from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"
import type { ReviewCommand } from "@open-base/core/talent/review/configuration/review-context"
import type { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import type { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import type { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"

type Context = Readonly<{
  repository: Pick<ReviewSheetRepository, "find" | "save">
  cycles: Pick<ReviewCycleRepository, "find">
  access: Pick<ReviewAccessAdapter, "prepare" | "revealReplay">
  accountId: string
  employeeId: string
  now: () => Date
}>
/** 本人のシートを作る。同じ冪等キーの再送は、今もそのシートを読めるときだけ前の結果を返す。 */
export class CreateReviewSheet {
  constructor(private readonly c: Context) {}
  async run(input: { id: string; cycle_id: string; goals: ReviewGoal[] }, command: ReviewCommand) {
    const access = await this.c.access.prepare("review:write")
    const cycle = await this.c.cycles.find(input.cycle_id)
    if (cycle === null) throw new ReviewError(404, "cycle_not_found")
    const sheet = ReviewSheetEntity.create(
      {
        id: input.id,
        cycle_id: input.cycle_id,
        goals: input.goals,
        evaluation_policy: cycle.data.evaluation_policy,
        owner_account_id: this.c.accountId,
        employee_id: this.c.employeeId,
      },
      this.c.now().toISOString(),
    )
    return this.c.repository.save(sheet, 0, command, access.guards, async () => {
      const read = await this.c.access.revealReplay(await this.c.repository.find(input.id))
      return read.guards
    })
  }
}
