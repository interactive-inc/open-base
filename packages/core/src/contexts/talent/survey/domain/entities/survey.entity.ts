import { z } from "zod"
import { SurveyChangeValue } from "@open-base/core/talent/survey/domain/values/survey-change.value"

export const surveySnapshotSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: SurveyChangeValue.schema,
  name: z.string(),
  status: z.enum(["draft", "open", "closed", "cancelled"]),
})
export type SurveySnapshot = z.infer<typeof surveySnapshotSchema>

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  name: string
  status: "cancelled" | "draft" | "closed" | "open"
  action: "draft" | "close" | "cancel" | "open"
  questions: string[]
  participants: string[]
  deadline: string
  reason: string | undefined
}>

export class SurveyEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly name
  readonly status
  readonly action
  readonly questions
  readonly participants
  readonly deadline
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.name = props.name
    this.status = props.status
    this.action = props.action
    this.questions = props.questions
    this.participants = props.participants
    this.deadline = props.deadline
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(
    previous: SurveySnapshot | null,
    input: SurveyChangeValue,
    employeeId: string,
    now: Date,
  ) {
    const command = new SurveyChangeValue(input)
    const id = command.id
    const expected_revision = command.expected_revision

    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== id ||
          previous.expected_revision + 1 !== expected_revision
        : expected_revision !== 0
    ) {
      return null
    }

    const action = command.action
    const participants = command.participants
    const questions = command.questions
    const deadline = command.deadline
    const name = command.name

    if (participants.includes(employeeId)) {
      return null
    }

    if (!previous) {
      if (action !== "draft") {
        return null
      }
    } else {
      if (previous.status === "open" && action !== "close" && action !== "cancel") {
        return null
      }

      if (previous.status === "draft" && action === "close") {
        return null
      }

      if (previous.status === "cancelled" || previous.status === "closed") {
        return null
      }

      const old = previous.command

      if (
        action !== "draft" &&
        (name !== old.name ||
          deadline !== old.deadline ||
          JSON.stringify(questions) !== JSON.stringify(old.questions) ||
          JSON.stringify(participants) !== JSON.stringify(old.participants))
      ) {
        return null
      }
    }

    if ((action === "open" || action === "draft") && deadline <= now.toISOString()) {
      return null
    }

    return new SurveyEntity({
      id,
      baseRevision: expected_revision,
      employeeId,
      name,
      status: action === "close" ? "closed" : action === "cancel" ? "cancelled" : action,
      action: command.action,
      questions: command.questions,
      participants: command.participants,
      deadline: command.deadline,
      reason: command.reason,
    })
  }
}
