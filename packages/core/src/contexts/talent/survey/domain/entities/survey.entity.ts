import { SurveyChangeValue } from "@open-base/core/talent/survey/domain/values/survey-change.value"

/** 直前の版のうち、次の版を確かめるのに使う項目。 */
type Previous = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  status: "draft" | "open" | "closed" | "cancelled"
  command: Readonly<{
    name: string
    questions: string[]
    participants: string[]
    deadline: string
  }>
}>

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
    previous: Previous | null,
    input: SurveyChangeValue,
    employeeId: string,
    now: Date,
  ) {
    const command = new SurveyChangeValue(input)

    if (
      previous
        ? previous.employee_id !== employeeId ||
          previous.id !== command.id ||
          previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    ) {
      return null
    }

    if (command.participants.includes(employeeId)) {
      return null
    }

    if (!previous) {
      if (command.action !== "draft") {
        return null
      }
    } else {
      if (previous.status === "open" && command.action !== "close" && command.action !== "cancel") {
        return null
      }

      if (previous.status === "draft" && command.action === "close") {
        return null
      }

      if (previous.status === "cancelled" || previous.status === "closed") {
        return null
      }

      const old = previous.command

      if (
        command.action !== "draft" &&
        (command.name !== old.name ||
          command.deadline !== old.deadline ||
          JSON.stringify(command.questions) !== JSON.stringify(old.questions) ||
          JSON.stringify(command.participants) !== JSON.stringify(old.participants))
      ) {
        return null
      }
    }

    if (
      (command.action === "open" || command.action === "draft") &&
      command.deadline <= now.toISOString()
    ) {
      return null
    }

    return new SurveyEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId,
      name: command.name,
      status:
        command.action === "close"
          ? "closed"
          : command.action === "cancel"
            ? "cancelled"
            : command.action,
      action: command.action,
      questions: command.questions,
      participants: command.participants,
      deadline: command.deadline,
      reason: command.reason,
    })
  }
}
