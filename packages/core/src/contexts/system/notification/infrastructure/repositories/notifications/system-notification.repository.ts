import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import type { NotificationDeliveryId } from "@open-base/core/system/notification/domain/schemas/notifications/notification-delivery-id.schema"
import type { NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"
import type { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { toSystemNotificationDelivery } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification-delivery"
import { toSystemNotificationMessage } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification-message"
import {
  prepareSystemNotificationPublicationBatch,
  type SystemNotificationPublication,
} from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/prepare-system-notification-publication-batch"

const maximumPublicationPayloadBytes = 1_000_000

type Props = Readonly<{
  context: SystemD1Context
}>

type DeliveryPayload = Readonly<{
  id: string
  messageId: string
  recipientAccountId: string
  deliveredAt: number
  readAt: number | null
}>

export type SystemNotification = Readonly<{
  delivery: NotificationDeliveryEntity
  message: NotificationMessageEntity
}>

export type SystemNotificationPage = Readonly<{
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

export type ListSystemNotificationsProps = Readonly<{
  recipientAccountId: AccountId
  read: boolean | null
  limit: number
  offset: number
  visibleDeliveryIds?: ReadonlyArray<string> | null
}>

export type MarkNotificationDeliveryReadProps = Readonly<{
  deliveryId: NotificationDeliveryId
  recipientAccountId: AccountId
  readAt: Date
}>
type SystemNotificationRepositoryContext = Props
type Context = SystemNotificationRepositoryContext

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
    const payload = toDeliveryPayload(deliveries)
    if (payload instanceof Error) return payload
    const database = this.c.context.env.DB
    return [
      prepareMessageInsert(database, message),
      ...(message.resourceScope === null ? [] : [prepareResourceScopeInsert(database, message)]),
      prepareDeliveryFanOut(database, message, payload),
      preparePublicationInvariant(database, message, payload),
    ]
  }

  /** 複数Messageのfan-outを件数に依存しない4文で他の業務statementと同時に確定する。 */
  preparePublishBatch(
    publications: ReadonlyArray<SystemNotificationPublication>,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    return prepareSystemNotificationPublicationBatch(this.c.context.env.DB, publications)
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
    if (publicationKeys.length === 0) return new Set<string>()
    const payload = JSON.stringify([...new Set(publicationKeys)])
    if (new TextEncoder().encode(payload).byteLength > maximumPublicationPayloadBytes) {
      return new Error("System Notification publication keys payload is too large")
    }
    try {
      const found = await toD1Statement(
        this.c.context.env.DB,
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
    if (statements instanceof Error) return statements
    try {
      const results = await this.c.context.env.DB.batch([...statements])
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
      const row = await prepareDeliverySelect(
        this.c.context.env.DB,
        deliveryId,
        recipientAccountId,
      ).first<Record<string, unknown>>()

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
        this.c.context.env.DB,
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
      const database = this.c.context.env.DB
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
        if (notification instanceof Error) return notification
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
        this.c.context.env.DB,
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
      if (!result.success) return new Error("System Notification record list did not succeed")
      const records: Array<SystemNotificationRecord> = []
      for (const raw of result.results) {
        const record = toSystemNotificationRecord(raw)
        if (record instanceof Error) return record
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
        this.c.context.env.DB,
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
    if (input.deliveryIds.length === 0) return 0
    const payload = JSON.stringify([...new Set(input.deliveryIds)])
    if (new TextEncoder().encode(payload).byteLength > maximumPublicationPayloadBytes) {
      return new Error("System Notification read selection is too large")
    }
    try {
      const result = await toD1Statement(
        this.c.context.env.DB,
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
      const database = this.c.context.env.DB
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
      if (rows.length === 0) return null

      const delivery = toSystemNotificationDelivery(rows[0])
      if (delivery instanceof Error) return delivery

      const transition = delivery.markRead(props.readAt)
      if (transition instanceof Error) return transition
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
        this.c.context.env.DB,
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
        this.c.context.env.DB,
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

function toDeliveryPayload(deliveries: NotificationDeliveryBatchValue): string | Error {
  const values: Array<DeliveryPayload> = deliveries.deliveries.map((delivery) => ({
    id: delivery.id,
    messageId: delivery.messageId,
    recipientAccountId: delivery.recipientAccountId,
    deliveredAt: delivery.deliveredAt.getTime(),
    readAt: delivery.readAt?.getTime() ?? null,
  }))
  const payload = JSON.stringify(values)

  return new TextEncoder().encode(payload).byteLength <= maximumPublicationPayloadBytes
    ? payload
    : new Error("System Notification publication payload is too large")
}

function prepareMessageInsert(
  database: D1Database,
  message: NotificationMessageEntity,
): D1PreparedStatement {
  if (message.publicationKey !== null) {
    return toD1Statement(
      database,
      sql`INSERT INTO system_notification_messages
           (id, kind, title, body, source_type, source_id, priority,
            action_type, action_id, dedupe_key, created_at)
         VALUES (${message.id}, ${message.kind}, ${message.title}, ${message.body}, ${message.source?.type ?? null}, ${message.source?.id ?? null}, ${message.priority}, ${message.action?.type ?? null}, ${message.action?.id ?? null}, ${message.publicationKey}, ${message.createdAt.getTime()})
         ON CONFLICT(dedupe_key) DO NOTHING`,
    )
  }
  return toD1Statement(
    database,
    sql`INSERT INTO system_notification_messages
         (id, kind, title, body, source_type, source_id, priority,
          action_type, action_id, created_at)
       VALUES (${message.id}, ${message.kind}, ${message.title}, ${message.body}, ${message.source?.type ?? null}, ${message.source?.id ?? null}, ${message.priority}, ${message.action?.type ?? null}, ${message.action?.id ?? null}, ${message.createdAt.getTime()})`,
  )
}

function prepareResourceScopeInsert(
  database: D1Database,
  message: NotificationMessageEntity,
): D1PreparedStatement {
  const scope = message.resourceScope
  if (scope === null) throw new Error("notification resource scope is missing")
  if (message.publicationKey !== null) {
    return toD1Statement(
      database,
      sql`INSERT INTO system_notification_resource_scopes
           (message_id, resource_type, resource_id)
         SELECT id, ${scope.type}, ${scope.id} FROM system_notification_messages WHERE dedupe_key = ${message.publicationKey}
         ON CONFLICT(message_id) DO NOTHING`,
    )
  }
  return toD1Statement(
    database,
    sql`INSERT INTO system_notification_resource_scopes
         (message_id, resource_type, resource_id)
       VALUES (${message.id}, ${scope.type}, ${scope.id})`,
  )
}

function prepareDeliveryFanOut(
  database: D1Database,
  message: NotificationMessageEntity,
  payload: string,
): D1PreparedStatement {
  if (message.publicationKey !== null) {
    return toD1Statement(
      database,
      sql`INSERT INTO system_notification_deliveries
           (id, message_id, recipient_account_id, delivered_at, read_at)
         SELECT
           json_extract(item.value, '$.id'),
           message.id,
           json_extract(item.value, '$.recipientAccountId'),
           json_extract(item.value, '$.deliveredAt'),
           NULL
         FROM json_each(${payload}) AS item
         INNER JOIN system_notification_messages AS message
           ON message.dedupe_key = ${message.publicationKey}
         INNER JOIN system_accounts AS account
           ON account.id = json_extract(item.value, '$.recipientAccountId')
          AND account.status = 'active'
         WHERE json_extract(item.value, '$.readAt') IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM system_notification_deliveries AS existing
             WHERE existing.message_id = message.id
               AND existing.recipient_account_id = account.id
           )`,
    )
  }
  return toD1Statement(
    database,
    sql`INSERT INTO system_notification_deliveries
         (id, message_id, recipient_account_id, delivered_at, read_at)
       SELECT
         json_extract(item.value, '$.id'),
         json_extract(item.value, '$.messageId'),
         json_extract(item.value, '$.recipientAccountId'),
         json_extract(item.value, '$.deliveredAt'),
         NULL
       FROM json_each(${payload}) AS item
       INNER JOIN system_accounts AS account
         ON account.id = json_extract(item.value, '$.recipientAccountId')
        AND account.status = 'active'
       WHERE json_extract(item.value, '$.messageId') = ${message.id}
         AND json_extract(item.value, '$.deliveredAt') >= ${message.createdAt.getTime()}
         AND json_extract(item.value, '$.readAt') IS NULL`,
  )
}

function preparePublicationInvariant(
  database: D1Database,
  message: NotificationMessageEntity,
  payload: string,
): D1PreparedStatement {
  if (message.publicationKey !== null) {
    return toD1Statement(
      database,
      sql`SELECT CASE WHEN
           json_array_length(${payload}) > 0
           AND EXISTS (
             SELECT 1 FROM system_notification_messages
             WHERE dedupe_key = ${message.publicationKey} AND kind = ${message.kind} AND title = ${message.title} AND body IS ${message.body}
               AND source_type IS ${message.source?.type ?? null} AND source_id IS ${message.source?.id ?? null}
               AND priority = ${message.priority} AND action_type IS ${message.action?.type ?? null} AND action_id IS ${message.action?.id ?? null}
           )
           AND (
             (${message.resourceScope?.type ?? null} IS NULL AND NOT EXISTS (
               SELECT 1 FROM system_notification_resource_scopes AS scope
               INNER JOIN system_notification_messages AS existing
                 ON existing.id = scope.message_id
               WHERE existing.dedupe_key = ${message.publicationKey}
             ))
             OR EXISTS (
               SELECT 1 FROM system_notification_resource_scopes AS scope
               INNER JOIN system_notification_messages AS existing
                 ON existing.id = scope.message_id
               WHERE existing.dedupe_key = ${message.publicationKey}
                 AND scope.resource_type = ${message.resourceScope?.type ?? null} AND scope.resource_id = ${message.resourceScope?.id ?? null}
             )
           )
           AND (
             SELECT count(*) FROM system_notification_deliveries AS delivery
             INNER JOIN system_notification_messages AS existing
               ON existing.id = delivery.message_id
             WHERE existing.dedupe_key = ${message.publicationKey}
           ) = json_array_length(${payload})
           AND NOT EXISTS (
             SELECT 1 FROM json_each(${payload}) AS item
             LEFT JOIN system_notification_deliveries AS delivery
               ON delivery.recipient_account_id = json_extract(item.value, '$.recipientAccountId')
              AND delivery.message_id = (
                SELECT id FROM system_notification_messages WHERE dedupe_key = ${message.publicationKey}
              )
             WHERE delivery.id IS NULL
           )
         THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
  return toD1Statement(
    database,
    sql`SELECT CASE WHEN
         json_array_length(${payload}) > 0
         AND EXISTS (
           SELECT 1 FROM system_notification_messages
           WHERE id = ${message.id} AND kind = ${message.kind} AND title = ${message.title} AND body IS ${message.body}
             AND source_type IS ${message.source?.type ?? null} AND source_id IS ${message.source?.id ?? null} AND created_at = ${message.createdAt.getTime()}
             AND priority = ${message.priority} AND action_type IS ${message.action?.type ?? null} AND action_id IS ${message.action?.id ?? null}
         )
         AND (
           (${message.resourceScope?.type ?? null} IS NULL AND NOT EXISTS (
             SELECT 1 FROM system_notification_resource_scopes WHERE message_id = ${message.id}
           ))
           OR EXISTS (
             SELECT 1 FROM system_notification_resource_scopes
             WHERE message_id = ${message.id} AND resource_type = ${message.resourceScope?.type ?? null} AND resource_id = ${message.resourceScope?.id ?? null}
           )
         )
         AND NOT EXISTS (
           SELECT 1
           FROM json_each(${payload}) AS item
           LEFT JOIN system_notification_deliveries AS delivery
             ON delivery.id = json_extract(item.value, '$.id')
            AND delivery.message_id = json_extract(item.value, '$.messageId')
            AND delivery.recipient_account_id = json_extract(item.value, '$.recipientAccountId')
            AND delivery.delivered_at = json_extract(item.value, '$.deliveredAt')
            AND delivery.read_at IS NULL
           WHERE delivery.id IS NULL
         )
       THEN 1 ELSE json_extract('', '$') END AS ok`,
  )
}

function prepareDeliverySelect(
  database: D1Database,
  deliveryId: NotificationDeliveryId,
  recipientAccountId: AccountId,
): D1PreparedStatement {
  return toD1Statement(
    database,
    sql`SELECT id, message_id, recipient_account_id, delivered_at, read_at, dismissed_at
       FROM system_notification_deliveries
       WHERE id = ${deliveryId} AND recipient_account_id = ${recipientAccountId} AND dismissed_at IS NULL
       LIMIT 1`,
  )
}

function prepareNotificationSelect(
  database: D1Database,
  deliveryId: NotificationDeliveryId,
  recipientAccountId: AccountId,
): D1PreparedStatement {
  return toD1Statement(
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
       WHERE delivery.id = ${deliveryId} AND delivery.recipient_account_id = ${recipientAccountId}
         AND delivery.dismissed_at IS NULL
       LIMIT 1`,
  )
}

function toSystemNotification(row: unknown): SystemNotification | Error {
  if (typeof row !== "object" || row === null || Array.isArray(row)) {
    return new Error("System Notification row is invalid")
  }

  const values = row as Record<string, unknown>
  const delivery = toSystemNotificationDelivery({
    id: values.delivery_id,
    message_id: values.message_id,
    recipient_account_id: values.recipient_account_id,
    delivered_at: values.delivered_at,
    read_at: values.read_at,
    dismissed_at: values.dismissed_at,
  })
  if (delivery instanceof Error) return delivery

  const message = toSystemNotificationMessage({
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
  if (message instanceof Error) return message
  if (message.id !== delivery.messageId) {
    return new Error("System Notification Message and Delivery do not match")
  }

  return Object.freeze({ message, delivery })
}

function toSystemNotificationRecord(raw: unknown): SystemNotificationRecord | Error {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return new Error("System Notification record is invalid")
  }
  const row = raw as Record<string, unknown>
  const strings = [row.id, row.message_id, row.kind, row.title]
  const optionalStrings = [row.body, row.action_url, row.action_type, row.action_id]
  if (
    strings.some((value) => typeof value !== "string" || value.length === 0) ||
    optionalStrings.some((value) => value !== null && typeof value !== "string") ||
    typeof row.delivered_at !== "number" ||
    !Number.isSafeInteger(row.delivered_at) ||
    (row.read_at !== null &&
      (typeof row.read_at !== "number" || !Number.isSafeInteger(row.read_at))) ||
    !["low", "normal", "high", "critical"].includes(row.priority as string) ||
    (row.resource_type === null) !== (row.resource_id === null) ||
    (row.resource_type !== null &&
      (typeof row.resource_type !== "string" || typeof row.resource_id !== "string"))
  ) {
    return new Error("System Notification record is invalid")
  }
  return Object.freeze({
    id: row.id as string,
    messageId: row.message_id as string,
    deliveredAt: row.delivered_at as number,
    readAt: row.read_at as number | null,
    kind: row.kind as string,
    title: row.title as string,
    body: row.body as string | null,
    priority: row.priority as SystemNotificationRecord["priority"],
    actionUrl: row.action_url as string | null,
    actionType: row.action_type as string | null,
    actionId: row.action_id as string | null,
    resourceScope:
      row.resource_type === null
        ? null
        : Object.freeze({ type: row.resource_type as string, id: row.resource_id as string }),
  })
}
