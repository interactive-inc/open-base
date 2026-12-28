type Props = Readonly<{
  body: string
  quoteMessageId: string | null
  attachmentIds: readonly string[]
  mentionUserIds: readonly string[]
  notificationRecipientIds: readonly string[]
}>

/** 引用と添付を含む本文。送信者や閲覧者の資格は呼び出す側が確認する。 */
export class MessageContentValue {
  readonly invalidField:
    | "body"
    | "quoteMessageId"
    | "attachmentIds"
    | "mentionUserIds"
    | "notificationRecipientIds"
    | null
  constructor(props: Props) {
    this.invalidField =
      props.body.length > 4000
        ? "body"
        : props.quoteMessageId === ""
          ? "quoteMessageId"
          : ((["attachmentIds", "mentionUserIds", "notificationRecipientIds"] as const).find(
              (key) => {
                const ids = props[key]

                return ids.includes("") || new Set(ids).size !== ids.length
              },
            ) ?? null)

    Object.freeze(this)
  }
}
