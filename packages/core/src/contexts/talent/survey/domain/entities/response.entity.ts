import { z } from "zod"
import { ResponseChangeValue } from "@open-base/core/talent/survey/domain/values/response-change.value"

export const responseSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: ResponseChangeValue.schema,
  survey_id: z.uuid(),
  status: z.enum(["submitted", "withdrawn"]),
})
export type ResponseSnapshot = z.infer<typeof responseSnapshotSchema>

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  surveyId: string
  status: "withdrawn" | "submitted"
  surveyRevision: number
  action: "amend" | "withdraw" | "submit"
  answers: string[]
  reason: string | undefined
}>

export class ResponseEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly surveyId
  readonly status
  readonly surveyRevision
  readonly action
  readonly answers
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.surveyId = props.surveyId
    this.status = props.status
    this.surveyRevision = props.surveyRevision
    this.action = props.action
    this.answers = props.answers
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(previous: ResponseSnapshot | null, input: ResponseChangeValue, employeeId: string) {
    const command = new ResponseChangeValue(input)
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

    const survey_id = command.survey_id
    const action = command.action

    if (!previous) {
      if (action !== "submit") {
        return null
      }
    } else if (
      previous.status === "withdrawn" ||
      previous.survey_id !== survey_id ||
      previous.command.survey_revision !== command.survey_revision ||
      action === "submit"
    ) {
      return null
    }

    return new ResponseEntity({
      id,
      baseRevision: expected_revision,
      employeeId,
      surveyId: survey_id,
      status: action === "withdraw" ? "withdrawn" : "submitted",
      surveyRevision: command.survey_revision,
      action: command.action,
      answers: command.answers,
      reason: command.reason,
    })
  }
}
