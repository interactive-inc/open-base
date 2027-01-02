import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  systemNotificationDeliveries as deliveries,
  systemNotificationMessages as messages,
  systemNotificationResourceScopes as scopes,
} from "@open-base/core/database/schema/messaging/notification"
import { UnavailableError } from "@open-base/core/lib/errors"
import { NotificationInboxAdapter } from "@open-base/core/messaging/notification/infrastructure/adapters/notification-inbox.adapter"
import type { InboxNotification } from "@open-base/core/messaging/notification/interface/queries/inbox-notification"
import { and, count, desc, eq, isNotNull, isNull } from "drizzle-orm"

type Scopes = ReadonlyArray<Readonly<{ type: string; id: string }>>

/** 二つの表に同じ名前の列があると取り違えるので、`id` は配信だけから読む。 */
const columns = {
  id: deliveries.id,
  messageId: deliveries.messageId,
  deliveredAt: deliveries.deliveredAt,
  readAt: deliveries.readAt,
  kind: messages.kind,
  title: messages.title,
  body: messages.body,
  sourceType: messages.sourceType,
  sourceId: messages.sourceId,
  actionType: messages.actionType,
  actionId: messages.actionId,
  priority: messages.priority,
  senderAccountId: messages.senderAccountId,
  senderLabel: messages.senderLabel,
  resourceType: scopes.resourceType,
  resourceId: scopes.resourceId,
}

/**
 * 本人の受信箱を読む。今も有効な本人に宛てた、非表示にしていない通知だけを返す。
 *
 * 一覧と件数には、受信者へ今見せてよい範囲を `visibleScopes` で渡せる。渡すと、異動などで外れた範囲の通知を除く。
 * どの範囲が見えるかは業務の事実なので、範囲を付けて通知を送る入口が読んで渡す。省くと範囲で絞らない。
 */
export class NotificationInbox {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 新しく届いた順の一覧と、ページによらない全体の件数。 */
  async list(
    props: Readonly<{
      recipientAccountId: string
      read: boolean | null
      limit: number
      offset: number
      visibleScopes?: Scopes
    }>,
  ): Promise<Readonly<{ items: InboxNotification[]; total: number }> | UnavailableError> {
    const visible = and(
      new NotificationInboxAdapter(this.c).visible(props),
      props.read === null
        ? undefined
        : props.read
          ? isNotNull(deliveries.readAt)
          : isNull(deliveries.readAt),
    )

    try {
      const results = await this.c.var.database.batch([
        this.rows()
          .where(visible)
          .orderBy(desc(deliveries.deliveredAt), desc(deliveries.id))
          .limit(props.limit)
          .offset(props.offset),
        this.c.var.database.select({ total: count() }).from(deliveries).where(visible),
      ])

      return {
        items: results[0].map((row) => this.toNotification(row)),
        total: results[1][0]?.total ?? 0,
      }
    } catch (cause) {
      return new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  async find(
    props: Readonly<{ deliveryId: string; recipientAccountId: string }>,
  ): Promise<InboxNotification | null | UnavailableError> {
    try {
      const row = await this.rows()
        .where(
          and(
            eq(deliveries.id, props.deliveryId),
            new NotificationInboxAdapter(this.c).visible(props),
          ),
        )
        .get()

      return row === undefined ? null : this.toNotification(row)
    } catch (cause) {
      return new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  async countUnread(
    props: Readonly<{ recipientAccountId: string; visibleScopes?: Scopes }>,
  ): Promise<number | UnavailableError> {
    try {
      const row = await this.c.var.database
        .select({ total: count() })
        .from(deliveries)
        .where(and(new NotificationInboxAdapter(this.c).visible(props), isNull(deliveries.readAt)))
        .get()

      return row?.total ?? 0
    } catch (cause) {
      return new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  private rows() {
    return this.c.var.database
      .select(columns)
      .from(deliveries)
      .innerJoin(messages, eq(messages.id, deliveries.messageId))
      .leftJoin(scopes, eq(scopes.messageId, deliveries.messageId))
      .$dynamic()
  }

  private toNotification(
    row: Awaited<ReturnType<ReturnType<NotificationInbox["rows"]>["all"]>>[number],
  ): InboxNotification {
    return {
      id: row.id,
      messageId: row.messageId,
      kind: row.kind,
      title: row.title,
      body: row.body,
      source: this.toReference(row.sourceType, row.sourceId),
      action: this.toReference(row.actionType, row.actionId),
      resourceScope: this.toReference(row.resourceType, row.resourceId),
      priority: row.priority,
      sender:
        row.senderAccountId === null && row.senderLabel === null
          ? null
          : { accountId: row.senderAccountId, label: row.senderLabel },
      deliveredAt: row.deliveredAt,
      readAt: row.readAt,
    }
  }

  private toReference(type: string | null, id: string | null) {
    return type === null || id === null ? null : { type, id }
  }
}
