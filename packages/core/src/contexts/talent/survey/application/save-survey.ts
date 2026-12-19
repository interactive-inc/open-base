import { SurveyEntity } from "@open-base/core/talent/survey/domain/entities/survey.entity"
import {
  surveyCommandSchema,
  type SurveyCommand,
} from "@open-base/core/talent/survey/domain/survey-command"
import type { SurveyRepository } from "@open-base/core/talent/survey/infrastructure/repositories/survey.repository"

export async function saveSurvey(
  repository: SurveyRepository,
  input: SurveyCommand,
  key: string,
  employeeId: string,
  now: Date,
  active: (ids: string[]) => Promise<boolean>,
) {
  const command = surveyCommandSchema.parse(input)
  const { previous, replay } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot.command) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((previous ? previous.expected_revision + 1 : 0) !== command.expected_revision)
    return "stale_survey_revision"
  const references: D1PreparedStatement[] = []
  const entity = SurveyEntity.change(previous, command, employeeId, now)
  if (entity && ["draft", "open"].includes(command.action) && !(await active(command.participants)))
    return "participant_unavailable"
  return entity ? repository.save(entity, key, references) : "invalid_survey_transition"
}
