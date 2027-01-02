import { UnprocessableError, ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ResponseRepository } from "@open-base/core/people/survey/infrastructure/repositories/response.repository"
import type { SurveyRepository } from "@open-base/core/people/survey/infrastructure/repositories/survey.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResponseChangeValue } from "@open-base/core/people/survey/domain/values/response-change.value"
import { ResponseEntity } from "@open-base/core/people/survey/domain/entities/response.entity"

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
    const command = new ResponseChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      survey_id: props.survey_id,
      survey_revision: props.survey_revision,
      action: props.action,
      answers: props.answers,
      reason: props.reason,
    })

    const loaded = await this.deps.responseRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!ResponseChangeValue.acceptsText(command)) {
      return new UnprocessableError("individual_number_detected")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_response_revision")
    }

    const response = loaded.latest
      ? loaded.latest.change(command, props.employeeId)
      : ResponseEntity.open(command, props.employeeId)

    if (response instanceof ApplicationError) {
      return response
    }

    if (props.action === "withdraw") {
      return this.deps.responseRepository.save(response, props.key)
    }

    const survey = await this.deps.surveyRepository.latest(props.survey_id)

    // 招待されていない人には、調査の有無を答えない。
    if (!survey?.isInvited(props.employeeId)) {
      return new ConflictError("survey_unavailable")
    }

    if (!survey.acceptsResponsesAt(props.now)) {
      return new ConflictError("survey_closed")
    }

    if (survey.revision !== props.survey_revision) {
      return new ConflictError("stale_survey_revision")
    }

    if (survey.version.questions.length !== props.answers.length) {
      return new ConflictError("survey_answers_incomplete")
    }

    return this.deps.responseRepository.save(response, props.key)
  }
}
