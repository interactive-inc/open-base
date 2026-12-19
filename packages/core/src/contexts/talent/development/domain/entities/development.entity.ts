import { z } from "zod"
import {
  developmentCommandSchema,
  type DevelopmentCommand,
} from "@open-base/core/talent/development/domain/development-command"

export const developmentSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: developmentCommandSchema,
  name: z.string(),
  kind: developmentCommandSchema.shape.kind,
  status: z.enum(["recorded", "enrolled", "completed", "withdrawn"]),
})
export type DevelopmentSnapshot = z.infer<typeof developmentSnapshotSchema>

export class DevelopmentEntity {
  private constructor(readonly snapshot: Readonly<DevelopmentSnapshot>) {}
  static change(
    previous: DevelopmentSnapshot | null,
    input: DevelopmentCommand,
    employeeId: string,
    today: string,
  ) {
    const command = developmentCommandSchema.parse(input)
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

    const { action, kind, name, on, evidence } = command
    if (!previous) {
      if (action !== (kind === "training" ? "enroll" : "record")) return null
    } else {
      if (
        previous.kind !== kind ||
        previous.status === "withdrawn" ||
        !["amend", "complete", "withdraw"].includes(action)
      )
        return null
      if (
        action === "complete" &&
        (previous.status !== "enrolled" || name !== previous.name || on < previous.command.on)
      )
        return null
      if (
        action === "withdraw" &&
        (name !== previous.name ||
          on !== previous.command.on ||
          command.level !== previous.command.level ||
          evidence !== previous.command.evidence ||
          command.expires_on !== previous.command.expires_on)
      )
        return null
    }
    const status =
      action === "withdraw"
        ? "withdrawn"
        : action === "complete"
          ? "completed"
          : (previous?.status ?? (kind === "training" ? "enrolled" : "recorded"))
    if (status === "completed" && !evidence) return null
    if ((status === "completed" || status === "recorded") && on > today) return null
    return new DevelopmentEntity({ ...base, name, kind, status })
  }
}
