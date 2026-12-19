import {
  recognitionCommandSchema,
  type RecognitionCommand,
} from "@open-base/core/talent/recognition/domain/recognition-command"
import { z } from "zod"

export const recognitionSnapshotSchema = recognitionCommandSchema.extend({
  sender_id: z.uuid(),
  month: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
})
export type RecognitionSnapshot = z.infer<typeof recognitionSnapshotSchema>
export class RecognitionEntity {
  private constructor(readonly snapshot: Readonly<RecognitionSnapshot>) {}
  static change(
    previous: RecognitionSnapshot | null,
    input: RecognitionCommand,
    sender: string,
    now: Date,
  ) {
    const command = recognitionCommandSchema.parse(input)
    if (command.recipient_id === sender) return null
    if (!previous) {
      if (command.expected_revision !== 0 || command.status !== "given") return null
    } else if (
      command.expected_revision !== 1 ||
      command.status !== "cancelled" ||
      previous.id !== command.id ||
      previous.sender_id !== sender ||
      previous.status !== "given" ||
      previous.recipient_id !== command.recipient_id ||
      previous.points !== command.points ||
      previous.message !== command.message
    )
      return null
    return new RecognitionEntity(
      Object.freeze({
        ...command,
        sender_id: sender,
        month: previous?.month ?? now.toISOString().slice(0, 7),
      }),
    )
  }
}
