import { ConflictError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  id: string
  recipientAccountId: string
  deliveredAt: Date
  readAt: Date | null
  dismissedAt: Date | null
}>

/** 一つの宛先へ届けた通知。既読と非表示は一度だけ付き、外さない。 */
export class NotificationDeliveryEntity {
  readonly id: Props["id"]
  readonly recipientAccountId: Props["recipientAccountId"]
  readonly deliveredAt: Props["deliveredAt"]
  readonly readAt: Props["readAt"]
  readonly dismissedAt: Props["dismissedAt"]

  constructor(props: Props) {
    this.id = props.id
    this.recipientAccountId = props.recipientAccountId
    this.deliveredAt = props.deliveredAt
    this.readAt = props.readAt
    this.dismissedAt = props.dismissedAt
    Object.freeze(this)
  }

  /** 既読にする。既読なら、時計のずれによらず最初に読んだ時刻のまま返す。 */
  read(at: Date): NotificationDeliveryEntity | ConflictError {
    if (this.readAt !== null) {
      return this
    }

    if (at < this.deliveredAt) {
      return new ConflictError("notification_not_delivered")
    }

    return this.with(at, this.dismissedAt)
  }

  /** 受信箱から消す。届いた時刻より前の時計では消せない。 */
  dismiss(at: Date): NotificationDeliveryEntity | ConflictError {
    if (at < this.deliveredAt) {
      return new ConflictError("notification_not_delivered")
    }

    return this.with(this.readAt, at)
  }

  /** 保存されている配信に、この変更が残っているか。既読は先に付いた時刻を残すので、付いていれば残ったとみなす。 */
  isSavedAs(saved: Pick<Props, "readAt" | "dismissedAt">): boolean {
    return this.dismissedAt === null
      ? saved.readAt !== null && saved.dismissedAt === null
      : saved.dismissedAt?.getTime() === this.dismissedAt.getTime()
  }

  private with(readAt: Date | null, dismissedAt: Date | null): NotificationDeliveryEntity {
    return new NotificationDeliveryEntity({
      id: this.id,
      recipientAccountId: this.recipientAccountId,
      deliveredAt: this.deliveredAt,
      readAt,
      dismissedAt,
    })
  }
}
