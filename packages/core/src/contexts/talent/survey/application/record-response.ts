import { ConflictError } from "@open-base/core/lib/errors"
import type { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"
import type { SurveyRepository } from "@open-base/core/talent/survey/infrastructure/repositories/survey.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResponseEntity } from "@open-base/core/talent/survey/domain/entities/response.entity"

type Deps = Readonly<{
  surveyRepository: SurveyRepository
  responseRepository: ResponseRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  survey_id: string
  survey_revision: number
  action: "amend" | "withdraw" | "submit"
  answers: string[]
  reason?: string | undefined
  key: string
  employeeId: string
  now: Date
}>

export class RecordResponse {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "employeeId", "now"])
    const loaded = await this.deps.responseRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay

    if (replay) {
      return sameJson(replay.snapshot.command, change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("stale_response_revision")
    }

    const entity = ResponseEntity.change(previous, change, props.employeeId)

    if (!entity) {
      return new ConflictError("invalid_response_transition")
    }

    if (entity.action === "withdraw") {
      return this.deps.responseRepository.save(entity, props.key)
    }

    const survey = await this.deps.surveyRepository.latest(entity.surveyId)

    // 招待されていない人には、調査の有無を答えない。
    if (!survey?.snapshot.command.participants.includes(props.employeeId)) {
      return new ConflictError("survey_unavailable")
    }

    if (
      survey.snapshot.status !== "open" ||
      survey.snapshot.command.deadline <= props.now.toISOString()
    ) {
      return new ConflictError("survey_closed")
    }

    if (survey.revision !== entity.surveyRevision) {
      return new ConflictError("stale_survey_revision")
    }

    if (survey.snapshot.command.questions.length !== entity.answers.length) {
      return new ConflictError("survey_answers_incomplete")
    }

    return this.deps.responseRepository.save(entity, props.key)
  }
}
