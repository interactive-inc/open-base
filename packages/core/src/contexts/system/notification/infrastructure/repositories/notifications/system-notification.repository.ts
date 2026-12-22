import { type NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import { type NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { type AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { type NotificationDeliveryId } from "@open-base/core/system/notification/lib/notifications/notification-delivery-id"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"
import {
  notificationPublicationStatements,
  maximumPublicationPayloadBytes,
} from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/notification-publication-statements"
import {
  type SystemNotificationPublication,
  publicationStatements,
} from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/publication-statements"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { prepareDeliverySelect } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/delivery-select"
import { prepareNotificationSelect } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/notification-select"
import { toSystemNotification } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification"
import { toSystemNotificationRecord } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification-record"
import { toSystemNotificationDelivery } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification-delivery"

export type SystemNotification = Readonly<{
  delivery: NotificationDeliveryEntity
  message: NotificationMessageEntity
}>

type SystemNotificationPage = Readonly<{
  items: ReadonlyArray<SystemNotification>
  total: number
}>

/** 既存の通知も含む、Account宛ての保存済み通知の読み取り投影。 */
export type SystemNotificationRecord = Readonly<{
  id: string
  messageId: string
  deliveredAt: number
  readAt: number | null
  kind: string
  title: string
  body: string | null
  priority: "low" | "normal" | "high" | "critical"
  actionUrl: string | null
  actionType: string | null
  actionId: string | null
  resourceScope: Readonly<{ type: string; id: string }> | null
}>

type ListSystemNotificationsProps = Readonly<{
  recipientAccountId: AccountId
  read: boolean | null
  limit: number
  offset: number
  visibleDeliveryIds?: ReadonlyArray<string> | null
}>

type MarkNotificationDeliveryReadProps = Readonly<{
  deliveryId: NotificationDeliveryId
  recipientAccountId: AccountId
  readAt: Date
}>

/** canonical MessageとAccount Deliveryだけを扱うportable D1 repository。 */
export class SystemNotificationRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 業務変更と通知を同じtransactionへ保存するための検証済みstatement。 */
  preparePublish(
    message: NotificationMessageEntity,
    deliveries: NotificationDeliveryBatchValue,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    return notificationPublicationStatements(this.c.env.DB, message, deliveries)
  }

  /** 複数Messageのfan-outを件数に依存しない4文で他の業務statementと同時に確定する。 */
  preparePublishBatch(
    publications: ReadonlyArray<SystemNotificationPublication>,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    return publicationStatements(this.c.env.DB, publications)
  }

  async listExistingPublicationKeys(
    publicationKeys: ReadonlyArray<string>,
  ): Promise<ReadonlySet<string> | Error> {
    if (
      !Array.isArray(publicationKeys) ||
      publicationKeys.some((key) => typeof key !== "string" || key.length < 1 || key.length > 512)
    ) {
      return new Error("System Notification publication keys are invalid")
    }

    if (publicationKeys.length === 0) {
      return new Set<string>()
    }

    const payload = JSON.stringify([...new Set(publicationKeys)])

    if (new TextEncoder().encode(payload).byteLength > maximumPublicationPayloadBytes) {
      return new Error("System Notification publication keys payload is too large")
    }

    try {
      const found = await toD1Statement(
        this.c.env.DB,
        sql`SELECT dedupe_key AS publication_key
           FROM system_notification_messages
          WHERE dedupe_key IN (SELECT value FROM json_each(${payload}))`,
      ).all<{ publication_key: string }>()

      return new Set(found.results.map((row) => row.publication_key))
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("System Notification key lookup failed")
    }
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
    deliveryId: NotificationDeliveryId,
    recipientAccountId: AccountId,
  ): Promise<NotificationDeliveryEntity | null | Error> {
    try {
      const row = await prepareDeliverySelect(this.c.env.DB, deliveryId, recipientAccountId).first<
        Record<string, unknown>
      >()

      return row === null ? null : toSystemNotificationDelivery(row)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to find System Notification Delivery")
    }
  }

  async findByDeliveryIdForAccount(
    deliveryId: NotificationDeliveryId,
    recipientAccountId: AccountId,
  ): Promise<SystemNotification | null | Error> {
    try {
      const row = await prepareNotificationSelect(
        this.c.env.DB,
        deliveryId,
        recipientAccountId,
      ).first<Record<string, unknown>>()

      return row === null ? null : toSystemNotification(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find System Notification")
    }
  }

  async findMany(props: ListSystemNotificationsProps): Promise<SystemNotificationPage | Error> {
    try {
      const database = this.c.env.DB
      const read = props.read === null ? null : props.read ? 1 : 0

      const visible =
        props.visibleDeliveryIds == null ? null : JSON.stringify(props.visibleDeliveryIds)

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
               AND (${visible} IS NULL OR delivery.id IN (SELECT value FROM json_each(${visible})))
             ORDER BY delivery.delivered_at DESC, delivery.id DESC
             LIMIT ${props.limit} OFFSET ${props.offset}`,
        ),
        toD1Statement(
          database,
          sql`SELECT count(*) AS total
             FROM system_notification_deliveries
             WHERE recipient_account_id = ${props.recipientAccountId}
               AND dismissed_at IS NULL
               AND (${read} IS NULL OR (read_at IS NOT NULL) = ${read})
               AND (${visible} IS NULL OR id IN (SELECT value FROM json_each(${visible})))`,
        ),
      ])

      if (results.length !== 2 || results.some((result) => !result.success)) {
        return new Error("System Notification list did not succeed")
      }

      const items: Array<SystemNotification> = []

      for (const row of results[0]?.results ?? []) {
        const notification = toSystemNotification(row)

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

  /** 旧kind/action URLを再解釈せず、受信者の未破棄通知を返す。 */
  async listRecordsForAccount(
    recipientAccountId: AccountId,
    read: boolean | null = null,
    deliveryId: string | null = null,
  ): Promise<ReadonlyArray<SystemNotificationRecord> | Error> {
    try {
      const readFlag = read === null ? null : read ? 1 : 0

      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT delivery.id, delivery.message_id, delivery.delivered_at, delivery.read_at,
                message.kind, message.title, message.body, message.priority,
                message.action_url, message.action_type, message.action_id,
                scope.resource_type, scope.resource_id
           FROM system_notification_deliveries AS delivery
           INNER JOIN system_notification_messages AS message ON message.id = delivery.message_id
           LEFT JOIN system_notification_resource_scopes AS scope ON scope.message_id = message.id
          WHERE delivery.recipient_account_id = ${recipientAccountId}
            AND delivery.dismissed_at IS NULL
            AND (${readFlag} IS NULL OR (delivery.read_at IS NOT NULL) = ${readFlag})
            AND (${deliveryId} IS NULL OR delivery.id = ${deliveryId})`,
      ).all()

      if (!result.success) {
        return new Error("System Notification record list did not succeed")
      }

      const records: Array<SystemNotificationRecord> = []

      for (const raw of result.results) {
        const record = toSystemNotificationRecord(raw)

        if (record instanceof Error) {
          return record
        }

        records.push(record)
      }

      return Object.freeze(records)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to list System Notification records")
    }
  }

  async countUnreadForAccount(
    recipientAccountId: AccountId,
    visibleDeliveryIds: ReadonlyArray<string> | null = null,
  ): Promise<number | Error> {
    try {
      const visible = visibleDeliveryIds === null ? null : JSON.stringify(visibleDeliveryIds)

      const total = await toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS total
           FROM system_notification_deliveries
           WHERE recipient_account_id = ${recipientAccountId} AND read_at IS NULL AND dismissed_at IS NULL
             AND (${visible} IS NULL OR id IN (SELECT value FROM json_each(${visible})))`,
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

  /** 製品側が可視性を確認したdeliveryだけを、受信Accountの既読へ遷移する。 */
  async markSelectedRecordsRead(
    input: Readonly<{
      recipientAccountId: AccountId
      deliveryIds: ReadonlyArray<string>
      readAt: Date
    }>,
  ): Promise<number | Error> {
    if (
      !Array.isArray(input.deliveryIds) ||
      input.deliveryIds.some((id) => typeof id !== "string" || id.length < 1 || id.length > 255) ||
      !(input.readAt instanceof Date) ||
      !Number.isSafeInteger(input.readAt.getTime())
    ) {
      return new Error("System Notification read selection is invalid")
    }

    if (input.deliveryIds.length === 0) {
      return 0
    }

    const payload = JSON.stringify([...new Set(input.deliveryIds)])

    if (new TextEncoder().encode(payload).byteLength > maximumPublicationPayloadBytes) {
      return new Error("System Notification read selection is too large")
    }

    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_notification_deliveries
            SET read_at = ${input.readAt.getTime()}
          WHERE recipient_account_id = ${input.recipientAccountId}
            AND id IN (SELECT value FROM json_each(${payload}))
            AND read_at IS NULL
            AND dismissed_at IS NULL
            AND delivered_at <= ${input.readAt.getTime()}`,
      ).run()

      const changes = result.meta.changes

      return Number.isSafeInteger(changes) && changes >= 0 && changes <= input.deliveryIds.length
        ? changes
        : new Error("System Notification read selection count is invalid")
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to mark System Notification read")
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
        prepareDeliverySelect(database, props.deliveryId, props.recipientAccountId),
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

      const delivery = toSystemNotificationDelivery(rows[0])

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
    recipientAccountId: AccountId,
    readAt: Date,
  ): Promise<number | Error> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_notification_deliveries
           SET read_at = ${readAt.getTime()}
           WHERE recipient_account_id = ${recipientAccountId}
             AND read_at IS NULL
             AND dismissed_at IS NULL
             AND delivered_at <= ${readAt.getTime()}`,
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
    deliveryId: NotificationDeliveryId,
    recipientAccountId: AccountId,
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
}
