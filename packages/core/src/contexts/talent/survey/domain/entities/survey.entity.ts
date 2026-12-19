import { z } from "zod"
import {
  surveyCommandSchema,
  type SurveyCommand,
} from "@open-base/core/talent/survey/domain/survey-command"

export const surveySnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: surveyCommandSchema,
  name: z.string(),
  status: z.enum(["draft", "open", "closed", "cancelled"]),
})
export type SurveySnapshot = z.infer<typeof surveySnapshotSchema>

export class SurveyEntity {
  private constructor(readonly snapshot: Readonly<SurveySnapshot>) {}
  static change(
    previous: SurveySnapshot | null,
    input: SurveyCommand,
    employeeId: string,
    now: Date,
  ) {
    const command = surveyCommandSchema.parse(input)
    const { id, expected_revision } = command
    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== id ||
          previous.expected_revision + 1 !== expected_revision
        : expected_revision !== 0
    )
      return null
    const base = { id, expected_revision, employee_id: employeeId, command }

    const { action, participants, questions, deadline, name } = command
    if (participants.includes(employeeId)) return null
    if (!previous) {
      if (action !== "draft") return null
    } else {
      if (previous.status === "open" && action !== "close" && action !== "cancel") return null
      if (previous.status === "draft" && action === "close") return null
      if (previous.status === "cancelled" || previous.status === "closed") return null
      const old = previous.command
      if (
        action !== "draft" &&
        (name !== old.name ||
          deadline !== old.deadline ||
          JSON.stringify(questions) !== JSON.stringify(old.questions) ||
          JSON.stringify(participants) !== JSON.stringify(old.participants))
      )
        return null
    }
    if ((action === "open" || action === "draft") && deadline <= now.toISOString()) return null
    return new SurveyEntity({
      ...base,
      name,
      status: action === "close" ? "closed" : action === "cancel" ? "cancelled" : action,
    })
  }
}
