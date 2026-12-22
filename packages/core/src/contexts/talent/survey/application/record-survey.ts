import { ConflictError } from "@open-base/core/lib/errors"
import type { SurveyRepository } from "@open-base/core/talent/survey/infrastructure/repositories/survey.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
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
    const change = omitKeys(props, ["key", "employeeId", "now", "areParticipantsActive"])
    const loaded = await this.deps.surveyRepository.load(props.id, props.key)
    const previous = loaded.previous
    const replay = loaded.replay

    if (replay) {
      return sameJson(replay.snapshot.command, change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((previous ? previous.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("stale_survey_revision")
    }

    const entity = SurveyEntity.change(previous, change, props.employeeId, props.now)

    if (entity && ["draft", "open"].includes(props.action) && !props.areParticipantsActive) {
      return new ConflictError("participant_unavailable")
    }

    return entity
      ? this.deps.surveyRepository.save(entity, props.key)
      : new ConflictError("invalid_survey_transition")
  }
}
