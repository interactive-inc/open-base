import { ConflictError } from "@open-base/core/lib/errors"
import type { RecognitionChangeValue } from "@open-base/core/talent/recognition/domain/values/recognition-change.value"

type Props = Readonly<{
  version: RecognitionChangeValue
  senderId: string
  /** 贈った月。取り消しても元の月のままにする。 */
  month: string
}>

/** 称賛の版。贈った版と、それを取り消す版の二つだけがある。 */
export class RecognitionEntity {
  readonly version
  readonly senderId
  readonly month

  constructor(props: Props) {
    this.version = props.version
    this.senderId = props.senderId
    this.month = props.month
    Object.freeze(this)
  }

  /** 称賛を贈る。自分には贈れない。 */
  static give(command: RecognitionChangeValue, senderId: string, now: Date) {
    if (
      command.recipient_id === senderId ||
      command.expected_revision !== 0 ||
      command.status !== "given"
    ) {
      return new ConflictError("invalid_recognition_transition")
    }

    return new RecognitionEntity({
      version: command,
      senderId,
      month: now.toISOString().slice(0, 7),
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 贈った内容を変えずに取り消す。 */
  cancel(command: RecognitionChangeValue, senderId: string) {
    if (
      command.recipient_id === senderId ||
      command.expected_revision !== 1 ||
      command.status !== "cancelled" ||
      command.id !== this.id ||
      this.senderId !== senderId ||
      this.version.status !== "given" ||
      command.recipient_id !== this.version.recipient_id ||
      command.points !== this.version.points ||
      command.message !== this.version.message
    ) {
      return new ConflictError("invalid_recognition_transition")
    }

    return new RecognitionEntity({ version: command, senderId, month: this.month })
  }
}
