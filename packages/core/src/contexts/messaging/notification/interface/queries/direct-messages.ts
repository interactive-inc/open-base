import { ActiveAccountIdsSql } from "@open-base/core/access/identity/interface/queries/active-account-ids-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  systemNotificationDeliveries as deliveries,
  systemNotificationMessages as messages,
} from "@open-base/core/database/schema/messaging/notification"
import { and, desc, eq, isNull, like, ne, or, sql } from "drizzle-orm"

type Props = Readonly<{
  accountId: string
  threadId?: string
  unread?: boolean
  limit: number
  offset: number
}>

/** 会話を指定しなければ受信箱。相手側の既読や非表示の状態は返さない。 */
export class DirectMessages {
  constructor(private readonly c: Context) {}

  private rows() {
    return this.c.var.database
      .select({
        message_id: messages.id,
        thread_id: messages.sourceId,
        sender_account_id: messages.senderAccountId,
        recipient_account_id: deliveries.recipientAccountId,
        title: messages.title,
        body: messages.body,
        sent_at: messages.createdAt,
        delivery_id: deliveries.id,
        read_at: deliveries.readAt,
        reply_to: messages.actionId,
      })
      .from(messages)
      .innerJoin(deliveries, eq(messages.id, deliveries.messageId))
  }

  async published(publicationKey: string) {
    return this.rows().where(eq(messages.dedupeKey, publicationKey)).get()
  }

  async execute(props: Props) {
    const received = and(
      eq(deliveries.recipientAccountId, props.accountId),
      isNull(deliveries.dismissedAt),
    )

    const rows = await this.rows()
      .where(
        and(
          sql`EXISTS ${new ActiveAccountIdsSql().execute({ accountIds: [props.accountId] })}`,
          eq(messages.kind, "system:message"),
          like(messages.dedupeKey, "direct:%"),
          props.threadId === undefined
            ? received
            : and(
                eq(messages.sourceId, props.threadId),
                or(
                  received,
                  and(
                    eq(messages.senderAccountId, props.accountId),
                    ne(deliveries.recipientAccountId, props.accountId),
                  ),
                ),
              ),
          props.unread ? and(received, isNull(deliveries.readAt)) : undefined,
        ),
      )
      .orderBy(desc(messages.createdAt), desc(sql`${messages}.rowid`))
      .limit(props.limit)
      .offset(props.offset)

    return rows.map((row) =>
      row.recipient_account_id === props.accountId
        ? row
        : { ...row, delivery_id: null, read_at: null },
    )
  }
}
