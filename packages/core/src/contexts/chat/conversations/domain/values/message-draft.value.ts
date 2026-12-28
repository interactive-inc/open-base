import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Props = Readonly<{
  body: string
  quoteMessageId?: string | null
  attachmentIds: readonly string[]
  mentionUserIds: readonly string[]
}>

/** 表示には入力順を残し、再送の照合では添付と宛先の順を問わない。 */
export class MessageDraftValue {
  readonly attachmentIds: readonly string[]
  readonly mentionUserIds: readonly string[]
  readonly body: string
  readonly quoteMessageId: string | null

  constructor(props: Props) {
    this.body = props.body
    this.quoteMessageId = props.quoteMessageId ?? null
    this.attachmentIds = Object.freeze([...new Set(props.attachmentIds)])
    this.mentionUserIds = Object.freeze([...new Set(props.mentionUserIds)])
    Object.freeze(this)
  }

  digest() {
    return toSha256Hex(
      JSON.stringify([
        this.body,
        this.quoteMessageId,
        this.attachmentIds.toSorted(),
        this.mentionUserIds.toSorted(),
      ]),
    )
  }

  /** 参加者以外の指定は送信を断る。引用元の投稿者が退出していれば通知しない。 */
  recipients(
    input: Readonly<{ members: readonly string[]; sender: string; quotedAuthor: string | null }>,
  ) {
    const members = new Set(input.members)

    if (this.mentionUserIds.some((id) => !members.has(id))) {
      return null
    }

    const ids = new Set(this.mentionUserIds)

    if (input.quotedAuthor !== null && members.has(input.quotedAuthor)) {
      ids.add(input.quotedAuthor)
    }

    ids.delete(input.sender)

    return [...ids]
  }

  acceptsAttachments(
    input: Readonly<{
      channelId: string
      userId: string
      attachments: readonly Readonly<{
        id: string
        channelId: string
        uploadedByUserId: string
        messageId: string | null
      }>[]
    }>,
  ) {
    const ids = new Set(this.attachmentIds)

    return (
      input.attachments.length === ids.size &&
      input.attachments.every(
        (item) =>
          ids.delete(item.id) &&
          item.channelId === input.channelId &&
          item.uploadedByUserId === input.userId &&
          item.messageId === null,
      )
    )
  }
}
