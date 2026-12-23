import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notification-delivery-batch.value"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"

type Publication = Readonly<{
  message: NotificationMessageEntity
  deliveries: NotificationDeliveryBatchValue
}>

type MessagePayload = Readonly<{
  id: string
  kind: string
  title: string
  body: string | null
  sourceType: string | null
  sourceId: string | null
  actionType: string | null
  actionId: string | null
  resourceType: string | null
  resourceId: string | null
  priority: string
  publicationKey: string | null
  createdAt: number
}>

type DeliveryPayload = Readonly<{
  id: string
  messageId: string
  recipientAccountId: string
  deliveredAt: number
}>

/** 通知を保存する文を組み立てる。業務の保存と同じbatchに入れられるよう、ここでは実行しない。 */
export class SystemNotificationPublicationAdapter {
  private static readonly maximumPayloadBytes = 1_000_000

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 一件の通知を、本文・参照先・配信・検査の文に分けて用意する。 */
  prepare(
    message: NotificationMessageEntity,
    deliveries: NotificationDeliveryBatchValue,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const payload = this.toDeliveryPayload(deliveries)

    if (payload instanceof Error) {
      return payload
    }

    return [
      this.prepareMessageInsert(message),
      ...(message.resourceScope === null ? [] : [this.prepareResourceScopeInsert(message)]),
      this.prepareDeliveryFanOut(message, payload),
      this.preparePublicationInvariant(message, payload),
    ]
  }

  /** Message、scope、Deliveryを4 SQL statementで作り、同一batchの業務変更も全rollback可能にする。 */
  prepareBatch(
    publications: ReadonlyArray<Publication>,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    const payload = this.toBatchPayload(publications)

    if (payload instanceof Error) {
      return payload
    }

    // 最後の検査は同じJSONを何度も読むため、値を一度だけ束縛してinputから参照する。
    const requestedMessages = sql`(SELECT messages FROM input)`
    const requestedDeliveries = sql`(SELECT deliveries FROM input)`

    return [
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_notification_messages
             (id, kind, title, body, source_type, source_id, priority,
              action_type, action_id, dedupe_key, created_at)
           SELECT
             json_extract(item.value, '$.id'),
             json_extract(item.value, '$.kind'),
             json_extract(item.value, '$.title'),
             json_extract(item.value, '$.body'),
             json_extract(item.value, '$.sourceType'),
             json_extract(item.value, '$.sourceId'),
             json_extract(item.value, '$.priority'),
             json_extract(item.value, '$.actionType'),
             json_extract(item.value, '$.actionId'),
             json_extract(item.value, '$.publicationKey'),
             json_extract(item.value, '$.createdAt')
           FROM json_each(${payload.messages}) AS item
           WHERE 1
           ON CONFLICT(dedupe_key) DO NOTHING`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_notification_resource_scopes
             (message_id, resource_type, resource_id)
           SELECT
             message.id,
             json_extract(item.value, '$.resourceType'),
             json_extract(item.value, '$.resourceId')
           FROM json_each(${payload.messages}) AS item
           INNER JOIN system_notification_messages AS message
             ON (
               json_extract(item.value, '$.publicationKey') IS NOT NULL
               AND message.dedupe_key = json_extract(item.value, '$.publicationKey')
             ) OR (
               json_extract(item.value, '$.publicationKey') IS NULL
               AND message.id = json_extract(item.value, '$.id')
             )
           WHERE json_extract(item.value, '$.resourceType') IS NOT NULL
           ON CONFLICT(message_id) DO NOTHING`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_notification_deliveries
             (id, message_id, recipient_account_id, delivered_at, read_at)
           SELECT
             json_extract(delivery.value, '$.id'),
             message.id,
             account.id,
             json_extract(delivery.value, '$.deliveredAt'),
             NULL
           FROM json_each(${payload.deliveries}) AS delivery
           INNER JOIN json_each(${payload.messages}) AS requested
             ON json_extract(requested.value, '$.id') = json_extract(delivery.value, '$.messageId')
           INNER JOIN system_notification_messages AS message
             ON (
               json_extract(requested.value, '$.publicationKey') IS NOT NULL
               AND message.dedupe_key = json_extract(requested.value, '$.publicationKey')
             ) OR (
               json_extract(requested.value, '$.publicationKey') IS NULL
               AND message.id = json_extract(requested.value, '$.id')
             )
           INNER JOIN system_accounts AS account
             ON account.id = json_extract(delivery.value, '$.recipientAccountId')
            AND account.status = 'active'
           WHERE 1
           ON CONFLICT(message_id, recipient_account_id) DO NOTHING`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`WITH input AS (SELECT ${payload.messages} AS messages, ${payload.deliveries} AS deliveries)
           SELECT CASE WHEN
             json_array_length(${requestedMessages}) > 0
             AND NOT EXISTS (
               SELECT 1 FROM json_each(${requestedMessages}) AS requested
               LEFT JOIN system_notification_messages AS message
                 ON (
                   json_extract(requested.value, '$.publicationKey') IS NOT NULL
                   AND message.dedupe_key = json_extract(requested.value, '$.publicationKey')
                 ) OR (
                   json_extract(requested.value, '$.publicationKey') IS NULL
                   AND message.id = json_extract(requested.value, '$.id')
                 )
               LEFT JOIN system_notification_resource_scopes AS scope
                 ON scope.message_id = message.id
               WHERE message.id IS NULL
                  OR message.kind IS NOT json_extract(requested.value, '$.kind')
                  OR message.title IS NOT json_extract(requested.value, '$.title')
                  OR message.body IS NOT json_extract(requested.value, '$.body')
                  OR message.source_type IS NOT json_extract(requested.value, '$.sourceType')
                  OR message.source_id IS NOT json_extract(requested.value, '$.sourceId')
                  OR message.priority IS NOT json_extract(requested.value, '$.priority')
                  OR message.action_type IS NOT json_extract(requested.value, '$.actionType')
                  OR message.action_id IS NOT json_extract(requested.value, '$.actionId')
                  OR scope.resource_type IS NOT json_extract(requested.value, '$.resourceType')
                  OR scope.resource_id IS NOT json_extract(requested.value, '$.resourceId')
                  OR (
                    json_extract(requested.value, '$.publicationKey') IS NULL
                    AND message.created_at IS NOT json_extract(requested.value, '$.createdAt')
                  )
             )
             AND NOT EXISTS (
               SELECT 1 FROM json_each(${requestedDeliveries}) AS delivery
               LEFT JOIN json_each(${requestedMessages}) AS requested
                 ON json_extract(requested.value, '$.id') = json_extract(delivery.value, '$.messageId')
               LEFT JOIN system_notification_messages AS message
                 ON (
                   json_extract(requested.value, '$.publicationKey') IS NOT NULL
                   AND message.dedupe_key = json_extract(requested.value, '$.publicationKey')
                 ) OR (
                   json_extract(requested.value, '$.publicationKey') IS NULL
                   AND message.id = json_extract(requested.value, '$.id')
                 )
               LEFT JOIN system_notification_deliveries AS existing
                 ON existing.message_id = message.id
                AND existing.recipient_account_id = json_extract(delivery.value, '$.recipientAccountId')
               WHERE requested.value IS NULL OR existing.id IS NULL
             )
             AND NOT EXISTS (
               SELECT 1 FROM json_each(${requestedMessages}) AS requested
               INNER JOIN system_notification_messages AS message
                 ON (
                   json_extract(requested.value, '$.publicationKey') IS NOT NULL
                   AND message.dedupe_key = json_extract(requested.value, '$.publicationKey')
                 ) OR (
                   json_extract(requested.value, '$.publicationKey') IS NULL
                   AND message.id = json_extract(requested.value, '$.id')
                 )
               WHERE (
                 SELECT count(*) FROM system_notification_deliveries AS existing
                 WHERE existing.message_id = message.id
               ) != (
                 SELECT count(*) FROM json_each(${requestedDeliveries}) AS delivery
                 WHERE json_extract(delivery.value, '$.messageId') =
                   json_extract(requested.value, '$.id')
               )
             )
           THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
    ]
  }

  private toDeliveryPayload(deliveries: NotificationDeliveryBatchValue): string | Error {
    const values: Array<DeliveryPayload & Readonly<{ readAt: number | null }>> =
      deliveries.deliveries.map((delivery) => ({
        id: delivery.id,
        messageId: delivery.messageId,
        recipientAccountId: delivery.recipientAccountId,
        deliveredAt: delivery.deliveredAt.getTime(),
        readAt: delivery.readAt?.getTime() ?? null,
      }))

    const payload = JSON.stringify(values)

    return new TextEncoder().encode(payload).byteLength <=
      SystemNotificationPublicationAdapter.maximumPayloadBytes
      ? payload
      : new Error("System Notification publication payload is too large")
  }

  private prepareMessageInsert(message: NotificationMessageEntity): D1PreparedStatement {
    if (message.publicationKey !== null) {
      return toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_notification_messages
             (id, kind, title, body, source_type, source_id, priority,
              action_type, action_id, dedupe_key, created_at)
           VALUES (${message.id}, ${message.kind}, ${message.title}, ${message.body}, ${message.source?.type ?? null}, ${message.source?.id ?? null}, ${message.priority}, ${message.action?.type ?? null}, ${message.action?.id ?? null}, ${message.publicationKey}, ${message.createdAt.getTime()})
           ON CONFLICT(dedupe_key) DO NOTHING`,
      )
    }

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO system_notification_messages
           (id, kind, title, body, source_type, source_id, priority,
            action_type, action_id, created_at)
         VALUES (${message.id}, ${message.kind}, ${message.title}, ${message.body}, ${message.source?.type ?? null}, ${message.source?.id ?? null}, ${message.priority}, ${message.action?.type ?? null}, ${message.action?.id ?? null}, ${message.createdAt.getTime()})`,
    )
  }

  private prepareResourceScopeInsert(message: NotificationMessageEntity): D1PreparedStatement {
    const scope = message.resourceScope

    if (scope === null) {
      throw new Error("notification resource scope is missing")
    }

    if (message.publicationKey !== null) {
      return toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_notification_resource_scopes
             (message_id, resource_type, resource_id)
           SELECT id, ${scope.type}, ${scope.id} FROM system_notification_messages WHERE dedupe_key = ${message.publicationKey}
           ON CONFLICT(message_id) DO NOTHING`,
      )
    }

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO system_notification_resource_scopes
           (message_id, resource_type, resource_id)
         VALUES (${message.id}, ${scope.type}, ${scope.id})`,
    )
  }

  private prepareDeliveryFanOut(
    message: NotificationMessageEntity,
    payload: string,
  ): D1PreparedStatement {
    if (message.publicationKey !== null) {
      return toD1Statement(
        this.c.env.DB,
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
      this.c.env.DB,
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

  private preparePublicationInvariant(
    message: NotificationMessageEntity,
    payload: string,
  ): D1PreparedStatement {
    if (message.publicationKey !== null) {
      return toD1Statement(
        this.c.env.DB,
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
      this.c.env.DB,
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

  private toBatchPayload(
    publications: ReadonlyArray<Publication>,
  ): Readonly<{ messages: string; deliveries: string }> | Error {
    if (!Array.isArray(publications) || publications.length === 0) {
      return new Error("System Notification publication batch is empty")
    }

    const messageIds = new Set<string>()
    const publicationKeys = new Set<string>()
    const deliveryIds = new Set<string>()
    const messages: MessagePayload[] = []
    const deliveries: DeliveryPayload[] = []

    for (const publication of publications) {
      if (
        typeof publication !== "object" ||
        publication === null ||
        !(publication.message instanceof NotificationMessageEntity) ||
        !(publication.deliveries instanceof NotificationDeliveryBatchValue)
      ) {
        return new Error("System Notification publication batch has invalid entities")
      }

      if (
        messageIds.has(publication.message.id) ||
        publication.deliveries.deliveries.length === 0
      ) {
        return new Error("System Notification publication batch has duplicate or empty messages")
      }

      messageIds.add(publication.message.id)

      if (publication.message.publicationKey !== null) {
        if (publicationKeys.has(publication.message.publicationKey)) {
          return new Error("System Notification publication batch has duplicate keys")
        }

        publicationKeys.add(publication.message.publicationKey)
      }

      messages.push({
        id: publication.message.id,
        kind: publication.message.kind,
        title: publication.message.title,
        body: publication.message.body,
        sourceType: publication.message.source?.type ?? null,
        sourceId: publication.message.source?.id ?? null,
        actionType: publication.message.action?.type ?? null,
        actionId: publication.message.action?.id ?? null,
        resourceType: publication.message.resourceScope?.type ?? null,
        resourceId: publication.message.resourceScope?.id ?? null,
        priority: publication.message.priority,
        publicationKey: publication.message.publicationKey,
        createdAt: publication.message.createdAt.getTime(),
      })

      const recipients = new Set<string>()

      for (const delivery of publication.deliveries.deliveries) {
        if (
          delivery.messageId !== publication.message.id ||
          delivery.isRead ||
          delivery.deliveredAt.getTime() < publication.message.createdAt.getTime() ||
          deliveryIds.has(delivery.id) ||
          recipients.has(delivery.recipientAccountId)
        ) {
          return new Error("System Notification publication batch has invalid deliveries")
        }

        deliveryIds.add(delivery.id)
        recipients.add(delivery.recipientAccountId)

        deliveries.push({
          id: delivery.id,
          messageId: delivery.messageId,
          recipientAccountId: delivery.recipientAccountId,
          deliveredAt: delivery.deliveredAt.getTime(),
        })
      }
    }

    const messagePayload = JSON.stringify(messages)
    const deliveryPayload = JSON.stringify(deliveries)
    const encoder = new TextEncoder()

    if (
      encoder.encode(messagePayload).byteLength + encoder.encode(deliveryPayload).byteLength >
      SystemNotificationPublicationAdapter.maximumPayloadBytes
    ) {
      return new Error("System Notification publication batch payload is too large")
    }

    return { messages: messagePayload, deliveries: deliveryPayload }
  }
}
