import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  systemNotificationDeliveries as deliveries,
  systemNotificationMessages as messages,
  systemNotificationResourceScopes as scopes,
} from "@open-base/core/database/schema/system/notification"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { ActiveAccountIdsSql } from "@open-base/core/system/identity/interface/queries/active-account-ids-sql"
import type { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { eq, sql } from "drizzle-orm"

type Saved = Readonly<{
  id: string
  createdAt: Date
  recipients: NotificationMessageEntity["recipients"]
}>

type Row = Readonly<{ id: string; created_at: number; recipients: string }>

/** 通知の本文と届け先を保存する。 */
export class NotificationMessageRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 通知を保存する文。業務の書き込みと同じバッチに並べると、両方が確定するか、両方が取り消される。
   *
   * 今は有効でない宛先が一人でもいれば、`recipient_not_found` の理由でバッチを止める。同じ公開の鍵の通知が既にあれば、
   * 何も足さずに進む。宛先の確認もしないので、届けた後に停止した人がいても再送は止まらない。
   */
  prepareSave(message: NotificationMessageEntity): ReadonlyArray<BatchStatement> {
    const database = this.c.var.database
    const recipients = JSON.stringify(message.recipients)
    const written = eq(messages.id, message.id)

    const active = new ActiveAccountIdsSql().execute({
      accountIds: message.recipients.map((recipient) => recipient.accountId),
    })

    const required = database
      .select({
        ok: sql`CASE
          WHEN (SELECT count(*) FROM ${active}) = ${message.recipients.length}
          OR EXISTS (SELECT 1 FROM ${messages} WHERE ${messages.dedupeKey} = ${message.publicationKey})
          THEN 1 ELSE json_extract('{}', 'recipient_not_found') END`,
      })
      .from(sql`(SELECT 1)`)

    const body = database
      .insert(messages)
      .values({
        id: message.id,
        kind: message.kind,
        title: message.title,
        body: message.body,
        sourceType: message.source?.type,
        sourceId: message.source?.id,
        actionType: message.action?.type,
        actionId: message.action?.id,
        priority: message.priority,
        senderAccountId: message.sender?.accountId,
        senderLabel: message.sender?.label,
        dedupeKey: message.publicationKey,
        createdAt: message.createdAt,
      })
      .onConflictDoNothing({ target: messages.dedupeKey })

    // 先に届けた通知があれば本文を足していないので、範囲と届け先も足さない。
    const scope = database.insert(scopes).select(
      database
        .select({
          messageId: messages.id,
          resourceType: sql<string>`${message.resourceScope?.type}`.as("resource_type"),
          resourceId: sql<string>`${message.resourceScope?.id}`.as("resource_id"),
        })
        .from(messages)
        .where(written),
    )

    const recipient = database.insert(deliveries).select(
      database
        .select({
          id: sql<string>`json_extract(recipient.value, '$.id')`.as("id"),
          messageId: messages.id,
          recipientAccountId: sql<string>`json_extract(recipient.value, '$.accountId')`.as(
            "recipient_account_id",
          ),
          deliveredAt: messages.createdAt,
          readAt: sql<null>`NULL`.as("read_at"),
          dismissedAt: sql<null>`NULL`.as("dismissed_at"),
        })
        .from(messages)
        .crossJoin(sql`json_each(${recipients}) AS recipient`)
        .where(written)
        .orderBy(sql`recipient.key`),
    )

    return message.resourceScope === null
      ? [required, body, recipient]
      : [required, body, scope, recipient]
  }

  /**
   * 通知を保存し、保存されている通知を返す。同じ公開の鍵の通知が既にあれば、中身を比べずに最初の通知を返す。
   *
   * `c.var.revisions` に渡した条件（`guards`）を同じバッチで先に確かめ、一つでも外れたら何も保存しない。止まった理由は、
   * 返す失敗の `cause` に残す。応答が途切れたときは読み直し、書けていれば成功にする。
   */
  async save(
    message: NotificationMessageEntity,
  ): Promise<Saved | NotFoundError | UnavailableError> {
    const connection = this.c.env.DB
    const guards = this.c.var.revisions.access.guards

    const stored = toD1Statement(
      connection,
      sql`SELECT ${messages.id}, ${messages.createdAt}, (
          SELECT json_group_array(json(recipient.value)) FROM (
            SELECT json_object('id', ${deliveries.id}, 'accountId', ${deliveries.recipientAccountId}) AS value
            FROM ${deliveries} WHERE ${deliveries.messageId} = ${messages.id}
            ORDER BY ${deliveries}.rowid
          ) AS recipient
        ) AS recipients
        FROM ${messages}
        WHERE ${messages.id} = ${message.id} OR ${messages.dedupeKey} = ${message.publicationKey}`,
    )

    try {
      const results = await connection.batch<Row>([
        ...guards,
        ...this.prepareSave(message).map((statement) => toD1Statement(connection, statement)),
        stored,
      ])

      const row = results.at(-1)?.results[0]

      return row === undefined
        ? new UnavailableError("notification_unavailable")
        : this.restore(row)
    } catch (cause) {
      if (isAbortedByGuard(cause, "recipient_not_found")) {
        return new NotFoundError("recipient_not_found", undefined, { cause })
      }

      // 条件が外れて止まったときに、先に届けた別の通知を成功として返さないよう、自分が書いた通知だけを探す。
      const row = await stored.first<Row>().catch(() => null)

      return row?.id === message.id
        ? this.restore(row)
        : new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  private restore(row: Row): Saved {
    return {
      id: row.id,
      createdAt: new Date(row.created_at),
      recipients: JSON.parse(row.recipients) as Saved["recipients"],
    }
  }
}
