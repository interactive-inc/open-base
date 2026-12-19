import { z } from "zod"
import {
  responseCommandSchema,
  type ResponseCommand,
} from "@open-base/core/talent/survey/domain/response-command"

export const responseSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: responseCommandSchema,
  survey_id: z.uuid(),
  status: z.enum(["submitted", "withdrawn"]),
})
export type ResponseSnapshot = z.infer<typeof responseSnapshotSchema>

export class ResponseEntity {
  private constructor(readonly snapshot: Readonly<ResponseSnapshot>) {}
  static change(previous: ResponseSnapshot | null, input: ResponseCommand, employeeId: string) {
    const command = responseCommandSchema.parse(input)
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

    const { survey_id, action } = command
    if (!previous) {
      if (action !== "submit") return null
    } else if (
      previous.status === "withdrawn" ||
      previous.survey_id !== survey_id ||
      previous.command.survey_revision !== command.survey_revision ||
      action === "submit"
    )
      return null
    return new ResponseEntity({
      ...base,
      survey_id,
      status: action === "withdraw" ? "withdrawn" : "submitted",
    })
  }
}
