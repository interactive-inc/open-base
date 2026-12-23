import { ResponseChangeValue } from "@open-base/core/talent/survey/domain/values/response-change.value"

/** 直前の版のうち、次の版を確かめるのに使う項目。 */
type Previous = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  survey_id: string
  status: "submitted" | "withdrawn"
  command: Readonly<{ survey_revision: number }>
}>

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
  static change(previous: Previous | null, input: ResponseChangeValue, employeeId: string) {
    const command = new ResponseChangeValue(input)

    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== command.id ||
          previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    ) {
      return null
    }

    if (!previous) {
      if (command.action !== "submit") {
        return null
      }
    } else if (
      previous.status === "withdrawn" ||
      previous.survey_id !== command.survey_id ||
      previous.command.survey_revision !== command.survey_revision ||
      command.action === "submit"
    ) {
      return null
    }

    return new ResponseEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId,
      surveyId: command.survey_id,
      status: command.action === "withdraw" ? "withdrawn" : "submitted",
      surveyRevision: command.survey_revision,
      action: command.action,
      answers: command.answers,
      reason: command.reason,
    })
  }
}
