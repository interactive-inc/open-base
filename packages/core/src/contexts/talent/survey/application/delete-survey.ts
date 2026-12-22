import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { SurveyRepository } from "@open-base/core/talent/survey/infrastructure/repositories/survey.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  surveyRepository: SurveyRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 調査を全ての版ごと消す。調査は危険度の低い記録なので、下書きも、締めた調査も、取り消した調査も消せる。調査に寄せられた
 * 回答は同じバッチで一緒に消す。消せるのは作成した人だけで、招待された人と他の人には無い調査として扱う。読んだ最新の版を
 * 前提にする。再送は無い調査として返す。
 */
export class DeleteSurvey {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.surveyRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("survey_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("stale_survey_revision", undefined, { cause: result })
    }

    return result
  }
}
