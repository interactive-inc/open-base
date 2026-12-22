import { RecognitionChangeValue } from "@open-base/core/talent/recognition/domain/values/recognition-change.value"
import { z } from "zod"

export const recognitionSnapshotSchema = RecognitionChangeValue.schema.extend({
  sender_id: z.uuid(),
  month: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
})
export type RecognitionSnapshot = z.infer<typeof recognitionSnapshotSchema>

type Props = Readonly<{
  id: string
  baseRevision: 0 | 1
  recipientId: string
  points: number
  message: string
  status: "cancelled" | "given"
  senderId: string
  month: string
  reason: string | undefined
}>

export class RecognitionEntity {
  readonly id
  readonly baseRevision
  readonly recipientId
  readonly points
  readonly message
  readonly status
  readonly senderId
  readonly month
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.recipientId = props.recipientId
    this.points = props.points
    this.message = props.message
    this.status = props.status
    this.senderId = props.senderId
    this.month = props.month
    this.reason = props.reason
    Object.freeze(this)
  }
  static change(
    previous: RecognitionSnapshot | null,
    input: RecognitionChangeValue,
    sender: string,
    now: Date,
  ) {
    const command = new RecognitionChangeValue(input)

    if (command.recipient_id === sender) {
      return null
    }

    if (!previous) {
      if (command.expected_revision !== 0 || command.status !== "given") {
        return null
      }
    } else if (
      command.expected_revision !== 1 ||
      command.status !== "cancelled" ||
      previous.id !== command.id ||
      previous.sender_id !== sender ||
      previous.status !== "given" ||
      previous.recipient_id !== command.recipient_id ||
      previous.points !== command.points ||
      previous.message !== command.message
    ) {
      return null
    }

    return new RecognitionEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      recipientId: command.recipient_id,
      points: command.points,
      message: command.message,
      status: command.status,
      senderId: sender,
      month: previous?.month ?? now.toISOString().slice(0, 7),
      reason: command.reason,
    })
  }
}
