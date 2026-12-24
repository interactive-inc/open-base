import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notification-delivery-batch.value"
import { SystemNotificationPublicationAdapter } from "@open-base/core/system/notification/infrastructure/adapters/system-notification-publication.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type SystemNotification = Readonly<{
  delivery: NotificationDeliveryEntity
  message: NotificationMessageEntity
}>

type SystemNotificationPage = Readonly<{
  items: ReadonlyArray<SystemNotification>
  total: number
}>

/** 通知に付けた開示の範囲。種類と識別子の両方が合うものを同じ範囲とみなす。 */
type NotificationScope = Readonly<{ type: string; id: string }>

type ListSystemNotificationsProps = Readonly<{
  recipientAccountId: AccountIdValue["value"]
  read: boolean | null
  limit: number
  offset: number
  visibleScopes?: ReadonlyArray<NotificationScope>
}>

type MarkNotificationDeliveryReadProps = Readonly<{
  deliveryId: NotificationDeliveryEntity["id"]
  recipientAccountId: AccountIdValue["value"]
  readAt: Date
}>

/**
 * canonical MessageとAccount Deliveryだけを扱うportable D1 repository。
 *
 * 一覧、件数、未読数、一括既読には、受信者へ今見せてよい範囲を `visibleScopes` で渡せる。渡すと、異動などで外れた範囲の
 * 通知を除く。どの範囲が見えるかは業務の事実なので、範囲を付けて通知を送る入口が読んで渡す。省くと範囲で絞らない。
 */
export class SystemNotificationRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 業務変更と通知を同じtransactionへ保存するための検証済みstatement。 */
  preparePublish(
    message: NotificationMessageEntity,
    deliveries: NotificationDeliveryBatchValue,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    return new SystemNotificationPublicationAdapter(this.c).prepare(message, deliveries)
  }

  /** 複数Messageのfan-outを件数に依存しない4文で他の業務statementと同時に確定する。 */
  preparePublishBatch(
    publications: ReadonlyArray<
      Readonly<{ message: NotificationMessageEntity; deliveries: NotificationDeliveryBatchValue }>
    >,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    return new SystemNotificationPublicationAdapter(this.c).prepareBatch(publications)
  }

  async publish(
    message: NotificationMessageEntity,
    deliveries: NotificationDeliveryBatchValue,
  ): Promise<void | Error> {
    const statements = this.preparePublish(message, deliveries)

    if (statements instanceof Error) {
      return statements
    }

    try {
      const results = await this.c.env.DB.batch([...statements])

      return results.length === statements.length && results.every((result) => result.success)
        ? undefined
        : new Error("System Notification publication did not succeed")
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to publish System Notification")
    }
  }

  async findDeliveryByIdForAccount(
    deliveryId: NotificationDeliveryEntity["id"],
    recipientAccountId: AccountIdValue["value"],
  ): Promise<NotificationDeliveryEntity | null | Error> {
    try {
      const row = await this.prepareDeliverySelect(deliveryId, recipientAccountId).first<
        Record<string, unknown>
      >()

      return row === null ? null : this.toDelivery(row)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to find System Notification Delivery")
    }
  }

  async findByDeliveryIdForAccount(
    deliveryId: NotificationDeliveryEntity["id"],
    recipientAccountId: AccountIdValue["value"],
  ): Promise<SystemNotification | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT
             delivery.id AS delivery_id,
             delivery.message_id,
             delivery.recipient_account_id,
             delivery.delivered_at,
             delivery.read_at,
             delivery.dismissed_at,
             message.id AS message_id_value,
             message.kind,
             message.title,
             message.body,
             message.source_type,
             message.source_id,
             message.priority,
             message.action_type,
             message.action_id,
             message.dedupe_key,
             scope.resource_type,
             scope.resource_id,
             message.created_at
           FROM system_notification_deliveries AS delivery
           INNER JOIN system_notification_messages AS message ON message.id = delivery.message_id
           LEFT JOIN system_notification_resource_scopes AS scope ON scope.message_id = message.id
           WHERE delivery.id = ${deliveryId} AND delivery.recipient_account_id = ${recipientAccountId}
             AND delivery.dismissed_at IS NULL
           LIMIT 1`,
      ).first<Record<string, unknown>>()

      return row === null ? null : this.toNotification(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find System Notification")
    }
  }

  async findMany(props: ListSystemNotificationsProps): Promise<SystemNotificationPage | Error> {
    try {
      const database = this.c.env.DB
      const read = props.read === null ? null : props.read ? 1 : 0

      const results = await database.batch([
        toD1Statement(
          database,
          sql`SELECT
               delivery.id AS delivery_id,
               delivery.message_id,
               delivery.recipient_account_id,
               delivery.delivered_at,
               delivery.read_at,
               delivery.dismissed_at,
               message.id AS message_id_value,
               message.kind,
               message.title,
               message.body,
               message.source_type,
               message.source_id,
               message.priority,
               message.action_type,
               message.action_id,
               message.dedupe_key,
               scope.resource_type,
               scope.resource_id,
               message.created_at
             FROM system_notification_deliveries AS delivery
             INNER JOIN system_notification_messages AS message ON message.id = delivery.message_id
             LEFT JOIN system_notification_resource_scopes AS scope ON scope.message_id = message.id
             WHERE delivery.recipient_account_id = ${props.recipientAccountId}
               AND delivery.dismissed_at IS NULL
               AND (${read} IS NULL OR (delivery.read_at IS NOT NULL) = ${read})
               ${this.withinScopes(props.visibleScopes)}
             ORDER BY delivery.delivered_at DESC, delivery.id DESC
             LIMIT ${props.limit} OFFSET ${props.offset}`,
        ),
        toD1Statement(
          database,
          sql`SELECT count(*) AS total
             FROM system_notification_deliveries AS delivery
             WHERE delivery.recipient_account_id = ${props.recipientAccountId}
               AND delivery.dismissed_at IS NULL
               AND (${read} IS NULL OR (delivery.read_at IS NOT NULL) = ${read})
               ${this.withinScopes(props.visibleScopes)}`,
        ),
      ])

      if (results.length !== 2 || results.some((result) => !result.success)) {
        return new Error("System Notification list did not succeed")
      }

      const items: Array<SystemNotification> = []

      for (const row of results[0]?.results ?? []) {
        const notification = this.toNotification(row)

        if (notification instanceof Error) {
          return notification
        }

        items.push(notification)
      }

      const total = (results[1]?.results?.[0] as Record<string, unknown> | undefined)?.total

      if (typeof total !== "number" || !Number.isSafeInteger(total) || total < 0) {
        return new Error("System Notification total is invalid")
      }

      return Object.freeze({ items: Object.freeze(items), total })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to list System Notifications")
    }
  }

  async countUnreadForAccount(
    recipientAccountId: AccountIdValue["value"],
    visibleScopes?: ReadonlyArray<NotificationScope>,
  ): Promise<number | Error> {
    try {
      const total = await toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS total
           FROM system_notification_deliveries AS delivery
           WHERE delivery.recipient_account_id = ${recipientAccountId}
             AND delivery.read_at IS NULL
             AND delivery.dismissed_at IS NULL
             ${this.withinScopes(visibleScopes)}`,
      ).first<number>("total")

      return typeof total === "number" && Number.isSafeInteger(total) && total >= 0
        ? total
        : new Error("System Notification unread count is invalid")
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to count unread System Notifications")
    }
  }

  async markDeliveryRead(
    props: MarkNotificationDeliveryReadProps,
  ): Promise<NotificationDeliveryEntity | null | Error> {
    try {
      const database = this.c.env.DB

      const results = await database.batch([
        toD1Statement(
          database,
          sql`UPDATE system_notification_deliveries
             SET read_at = coalesce(read_at, ${props.readAt.getTime()})
             WHERE id = ${props.deliveryId}
               AND recipient_account_id = ${props.recipientAccountId}
               AND dismissed_at IS NULL
               AND delivered_at <= ${props.readAt.getTime()}
               AND (read_at IS NULL OR read_at <= ${props.readAt.getTime()})`,
        ),
        this.prepareDeliverySelect(props.deliveryId, props.recipientAccountId),
      ])

      if (results.length !== 2 || results.some((result) => !result.success)) {
        return new Error("System Notification read transition did not succeed")
      }

      const rows = results[1]?.results

      if (!Array.isArray(rows) || rows.length > 1) {
        return new Error("System Notification Delivery result is invalid")
      }

      if (rows.length === 0) {
        return null
      }

      const delivery = this.toDelivery(rows[0])

      if (delivery instanceof Error) {
        return delivery
      }

      const transition = delivery.markRead(props.readAt)

      if (transition instanceof Error) {
        return transition
      }

      if (!delivery.isRead) {
        return new Error("System Notification read transition was not persisted")
      }

      return delivery
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to mark System Notification Delivery read")
    }
  }

  async markAllDeliveriesRead(
    recipientAccountId: AccountIdValue["value"],
    readAt: Date,
    visibleScopes?: ReadonlyArray<NotificationScope>,
  ): Promise<number | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_notification_deliveries AS delivery
           SET read_at = ${readAt.getTime()}
           WHERE delivery.recipient_account_id = ${recipientAccountId}
             AND delivery.read_at IS NULL
             AND delivery.dismissed_at IS NULL
             AND delivery.delivered_at <= ${readAt.getTime()}
             ${this.withinScopes(visibleScopes)}`,
      ).run()

      const changes = result.meta.changes

      return Number.isSafeInteger(changes) && changes >= 0
        ? changes
        : new Error("System Notification read-all count is invalid")
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to mark all System Notifications read")
    }
  }

  async dismissDelivery(
    deliveryId: NotificationDeliveryEntity["id"],
    recipientAccountId: AccountIdValue["value"],
    dismissedAt: Date,
  ): Promise<boolean | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_notification_deliveries
           SET dismissed_at = ${dismissedAt.getTime()}
           WHERE id = ${deliveryId} AND recipient_account_id = ${recipientAccountId}
             AND dismissed_at IS NULL AND delivered_at <= ${dismissedAt.getTime()}`,
      ).run()

      return result.meta.changes === 1
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to dismiss System Notification")
    }
  }

  /**
   * `delivery` の通知が、渡された範囲の内にある条件。範囲を付けていない通知は、宛先のほかに開示を限っていないので、
   * 範囲を一つも渡されなくても残す。
   */
  private withinScopes(visibleScopes: ReadonlyArray<NotificationScope> | undefined) {
    if (visibleScopes === undefined) {
      return sql.empty()
    }

    const scopes = JSON.stringify(
      visibleScopes.map((scope) => ({ type: scope.type, id: scope.id })),
    )

    return sql`AND NOT EXISTS (
      SELECT 1 FROM system_notification_resource_scopes AS required
      WHERE required.message_id = delivery.message_id
        AND NOT EXISTS (
          SELECT 1 FROM json_each(${scopes}) AS visible
          WHERE json_extract(visible.value, '$.type') = required.resource_type
            AND json_extract(visible.value, '$.id') = required.resource_id
        )
    )`
  }

  private prepareDeliverySelect(
    deliveryId: NotificationDeliveryEntity["id"],
    recipientAccountId: AccountIdValue["value"],
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT id, message_id, recipient_account_id, delivered_at, read_at, dismissed_at
         FROM system_notification_deliveries
         WHERE id = ${deliveryId} AND recipient_account_id = ${recipientAccountId} AND dismissed_at IS NULL
         LIMIT 1`,
    )
  }

  private toNotification(row: unknown): SystemNotification | Error {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      return new Error("System Notification row is invalid")
    }

    const values = row as Record<string, unknown>

    const delivery = this.toDelivery({
      id: values.delivery_id,
      message_id: values.message_id,
      recipient_account_id: values.recipient_account_id,
      delivered_at: values.delivered_at,
      read_at: values.read_at,
      dismissed_at: values.dismissed_at,
    })

    if (delivery instanceof Error) {
      return delivery
    }

    const message = this.toMessage({
      id: values.message_id_value,
      kind: values.kind,
      title: values.title,
      body: values.body,
      source_type: values.source_type,
      source_id: values.source_id,
      priority: values.priority,
      action_type: values.action_type,
      action_id: values.action_id,
      dedupe_key: values.dedupe_key,
      resource_type: values.resource_type,
      resource_id: values.resource_id,
      created_at: values.created_at,
    })

    if (message instanceof Error) {
      return message
    }

    if (message.id !== delivery.messageId) {
      return new Error("System Notification Message and Delivery do not match")
    }

    return Object.freeze({ message, delivery })
  }

  /** untrustedなD1 rowをcanonical Notification Deliveryへfail closedに変換する。 */
  private toDelivery(row: unknown): NotificationDeliveryEntity | Error {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      return new Error("System Notification Delivery row is invalid")
    }

    const record = row as Record<string, unknown>

    return NotificationDeliveryEntity.create({
      id: record.id,
      messageId: record.message_id,
      recipientAccountId: record.recipient_account_id,
      deliveredAt:
        typeof record.delivered_at === "number"
          ? new Date(record.delivered_at)
          : record.delivered_at,
      readAt:
        record.read_at === null
          ? null
          : typeof record.read_at === "number"
            ? new Date(record.read_at)
            : record.read_at,
      dismissedAt:
        record.dismissed_at == null
          ? null
          : typeof record.dismissed_at === "number"
            ? new Date(record.dismissed_at)
            : record.dismissed_at,
    })
  }

  /** untrustedなD1 rowをcanonical Notification Messageへfail closedに変換する。 */
  private toMessage(row: unknown): NotificationMessageEntity | Error {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      return new Error("System Notification Message row is invalid")
    }

    const record = row as Record<string, unknown>

    return NotificationMessageEntity.create({
      id: record.id,
      kind: record.kind,
      title: record.title,
      body: record.body,
      source:
        record.source_type === null && record.source_id === null
          ? null
          : { type: record.source_type, id: record.source_id },
      action:
        record.action_type == null && record.action_id == null
          ? null
          : { type: record.action_type, id: record.action_id },
      resourceScope:
        record.resource_type == null && record.resource_id == null
          ? null
          : { type: record.resource_type, id: record.resource_id },
      priority: record.priority ?? "normal",
      publicationKey: record.dedupe_key ?? null,
      createdAt:
        typeof record.created_at === "number" ? new Date(record.created_at) : record.created_at,
    })
  }
}
