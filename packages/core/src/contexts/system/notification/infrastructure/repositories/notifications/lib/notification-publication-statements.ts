import { type NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"
import { type NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export const maximumPublicationPayloadBytes = 1_000_000

type DeliveryPayload = Readonly<{
  id: string
  messageId: string
  recipientAccountId: string
  deliveredAt: number
  readAt: number | null
}>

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
  if (scope === null) {
    throw new Error("notification resource scope is missing")
  }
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

export function notificationPublicationStatements(
  database: D1Database,
  message: NotificationMessageEntity,
  deliveries: NotificationDeliveryBatchValue,
): ReadonlyArray<D1PreparedStatement> | Error {
  const payload = toDeliveryPayload(deliveries)
  if (payload instanceof Error) {
    return payload
  }
  return [
    prepareMessageInsert(database, message),
    ...(message.resourceScope === null ? [] : [prepareResourceScopeInsert(database, message)]),
    prepareDeliveryFanOut(database, message, payload),
    preparePublicationInvariant(database, message, payload),
  ]
}
