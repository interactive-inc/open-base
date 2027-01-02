import { UnprocessableError, ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { SurveyRepository } from "@open-base/core/talent/survey/infrastructure/repositories/survey.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SurveyChangeValue } from "@open-base/core/talent/survey/domain/values/survey-change.value"
import { SurveyEntity } from "@open-base/core/talent/survey/domain/entities/survey.entity"

type Deps = Readonly<{
  surveyRepository: SurveyRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  action: "draft" | "cancel" | "open" | "close"
  questions: string[]
  participants: string[]
  deadline: string
  reason?: string | undefined
  key: string
  employeeId: string
  now: Date
  /** 招待する人が全員在籍しているか。 */
  areParticipantsActive: boolean
}>

export class RecordSurvey {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new SurveyChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      action: props.action,
      questions: props.questions,
      participants: props.participants,
      deadline: props.deadline,
      reason: props.reason,
    })

    const loaded = await this.deps.surveyRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!SurveyChangeValue.acceptsText(command)) {
      return new UnprocessableError("individual_number_detected")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("stale_survey_revision")
    }

    const survey = loaded.latest
      ? loaded.latest.change(command, props.employeeId, props.now)
      : SurveyEntity.open(command, props.employeeId, props.now)

    if (survey instanceof ApplicationError) {
      return survey
    }

    if (["draft", "open"].includes(props.action) && !props.areParticipantsActive) {
      return new ConflictError("participant_unavailable")
    }

    return this.deps.surveyRepository.save(survey, props.key)
  }
}
