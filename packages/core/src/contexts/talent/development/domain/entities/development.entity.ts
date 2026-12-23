import { DevelopmentChangeValue } from "@open-base/core/talent/development/domain/values/development-change.value"

/** 直前の版のうち、次の版を確かめるのに使う項目。 */
type Previous = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  name: string
  kind: "skill" | "qualification" | "training"
  status: "recorded" | "enrolled" | "completed" | "withdrawn"
  command: Readonly<{
    on: string
    expires_on: string | null
    evidence: string | null
    level: number | null
  }>
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  name: string
  kind: "skill" | "qualification" | "training"
  status: "recorded" | "withdrawn" | "enrolled" | "completed"
  action: "record" | "amend" | "enroll" | "complete" | "withdraw"
  on: string
  expiresOn: string | null
  evidence: string | null
  level: number | null
  reason: string | undefined
}>

export class DevelopmentEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly name
  readonly kind
  readonly status
  readonly action
  readonly on
  readonly expiresOn
  readonly evidence
  readonly level
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.name = props.name
    this.kind = props.kind
    this.status = props.status
    this.action = props.action
    this.on = props.on
    this.expiresOn = props.expiresOn
    this.evidence = props.evidence
    this.level = props.level
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(
    previous: Previous | null,
    input: DevelopmentChangeValue,
    employeeId: string,
    today: string,
  ) {
    const command = new DevelopmentChangeValue(input)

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
      if (command.action !== (command.kind === "training" ? "enroll" : "record")) {
        return null
      }
    } else {
      if (
        previous.kind !== command.kind ||
        previous.status === "withdrawn" ||
        !["amend", "complete", "withdraw"].includes(command.action)
      ) {
        return null
      }

      if (
        command.action === "complete" &&
        (previous.status !== "enrolled" ||
          command.name !== previous.name ||
          command.on < previous.command.on)
      ) {
        return null
      }

      if (
        command.action === "withdraw" &&
        (command.name !== previous.name ||
          command.on !== previous.command.on ||
          command.level !== previous.command.level ||
          command.evidence !== previous.command.evidence ||
          command.expires_on !== previous.command.expires_on)
      ) {
        return null
      }
    }

    const status =
      command.action === "withdraw"
        ? "withdrawn"
        : command.action === "complete"
          ? "completed"
          : (previous?.status ?? (command.kind === "training" ? "enrolled" : "recorded"))

    if (status === "completed" && !command.evidence) {
      return null
    }

    if ((status === "completed" || status === "recorded") && command.on > today) {
      return null
    }

    return new DevelopmentEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId,
      name: command.name,
      kind: command.kind,
      status,
      action: command.action,
      on: command.on,
      expiresOn: command.expires_on,
      evidence: command.evidence,
      level: command.level,
      reason: command.reason,
    })
  }
}
