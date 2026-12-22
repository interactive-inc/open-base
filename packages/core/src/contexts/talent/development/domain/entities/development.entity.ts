import { z } from "zod"
import { DevelopmentChangeValue } from "@open-base/core/talent/development/domain/values/development-change.value"

export const developmentSnapshotSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: DevelopmentChangeValue.schema,
  name: z.string(),
  kind: DevelopmentChangeValue.schema.shape.kind,
  status: z.enum(["recorded", "enrolled", "completed", "withdrawn"]),
})
export type DevelopmentSnapshot = z.infer<typeof developmentSnapshotSchema>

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
    previous: DevelopmentSnapshot | null,
    input: DevelopmentChangeValue,
    employeeId: string,
    today: string,
  ) {
    const command = new DevelopmentChangeValue(input)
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
    const kind = command.kind
    const name = command.name
    const on = command.on
    const evidence = command.evidence

    if (!previous) {
      if (action !== (kind === "training" ? "enroll" : "record")) {
        return null
      }
    } else {
      if (
        previous.kind !== kind ||
        previous.status === "withdrawn" ||
        !["amend", "complete", "withdraw"].includes(action)
      ) {
        return null
      }

      if (
        action === "complete" &&
        (previous.status !== "enrolled" || name !== previous.name || on < previous.command.on)
      ) {
        return null
      }

      if (
        action === "withdraw" &&
        (name !== previous.name ||
          on !== previous.command.on ||
          command.level !== previous.command.level ||
          evidence !== previous.command.evidence ||
          command.expires_on !== previous.command.expires_on)
      ) {
        return null
      }
    }

    const status =
      action === "withdraw"
        ? "withdrawn"
        : action === "complete"
          ? "completed"
          : (previous?.status ?? (kind === "training" ? "enrolled" : "recorded"))

    if (status === "completed" && !evidence) {
      return null
    }

    if ((status === "completed" || status === "recorded") && on > today) {
      return null
    }

    return new DevelopmentEntity({
      id,
      baseRevision: expected_revision,
      employeeId,
      name,
      kind,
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
