import { chunksOf } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  systemNotificationDeliveries as deliveries,
  systemNotificationMessages as messages,
  systemNotificationResourceScopes as scopes,
} from "@open-base/core/database/schema/messaging/notification"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { ActiveAccountIdsSql } from "@open-base/core/access/identity/interface/queries/active-account-ids-sql"
import type { NotificationMessageEntity } from "@open-base/core/messaging/notification/domain/entities/notification-message.entity"
import { eq, sql } from "drizzle-orm"

// 本文は一通あたり最大 13 引数。7 通ずつなら D1 の一文 100 引数に収まる。
const messagesPerInsert = 7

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

  /** 一斉通知の初回の宛先数を、現在の所属・既読・非表示の状態にかかわらず返す。 */
  async findBroadcast(key: string) {
    const connection = this.c.env.DB

    const found = await connection.batch<{
      id: string
      kind: string
      title: string
      body: string | null
      source: string | null
      audience: string | null
      sender: string | null
      count: number
    }>([
      ...this.c.var.revisions.access.guards,
      toD1Statement(
        connection,
        sql`SELECT ${messages.id} AS id, ${messages.kind} AS kind,
        ${messages.title} AS title, ${messages.body} AS body,
        ${messages.sourceType} AS source, ${messages.sourceId} AS audience,
        ${messages.senderAccountId} AS sender,
        (SELECT count(*) FROM ${deliveries} WHERE ${deliveries.messageId} = ${messages.id}) AS count
        FROM ${messages} WHERE ${messages.dedupeKey} = ${key}`,
      ),
    ])

    return found.at(-1)?.results[0] ?? null
  }

  /**
   * 通知を保存する文。業務の書き込みと同じバッチに並べると、両方が確定するか、両方が取り消される。
   *
   * 今は有効でない宛先が一人でもいれば、`recipient_not_found` の理由でバッチを止める。同じ公開の鍵の通知が既にあれば、
   * 何も足さずに進む。宛先の確認もしないので、届けた後に停止した人がいても再送は止まらない。
   */
  prepareSave(
    input: NotificationMessageEntity | readonly NotificationMessageEntity[],
  ): ReadonlyArray<BatchStatement> {
    const batch = "recipients" in input ? [input] : input

    // 同じ鍵の再送は最初の通知を残す。後の宛先は検査の対象にも含めない。
    const keys = new Set<string>()

    const pending = batch.filter((message) => {
      if (message.publicationKey === null) {
        return true
      }

      if (keys.has(message.publicationKey)) {
        return false
      }

      keys.add(message.publicationKey)

      return true
    })

    if (pending.length === 0) {
      return []
    }

    const database = this.c.var.database

    const single = pending.length === 1 ? pending[0]! : null

    const targets = pending.map((message) => ({
      key: message.publicationKey,
      ids: message.recipients.map((recipient) => recipient.accountId),
    }))

    const active = new ActiveAccountIdsSql().execute({
      accountIds: single ? targets[0]!.ids : targets.flatMap((target) => target.ids),
    })

    const required = abortUnless({
      database,
      condition: single
        ? sql`(SELECT count(*) FROM ${active}) = ${single.recipients.length}
          OR EXISTS (SELECT 1 FROM ${messages} WHERE ${messages.dedupeKey} = ${single.publicationKey})`
        : sql`NOT EXISTS (
            SELECT 1 FROM json_each(${JSON.stringify(targets)}) AS target
            CROSS JOIN json_each(target.value, '$.ids') AS account
            WHERE account.value NOT IN ${active}
              AND NOT EXISTS (
                SELECT 1 FROM ${messages} WHERE ${messages.dedupeKey} = json_extract(target.value, '$.key')
              )
          )`,
      reason: "recipient_not_found",
    })

    const statements: BatchStatement[] = [required]

    for (const group of chunksOf(pending, messagesPerInsert)) {
      const rows = group.map((message) => ({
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
      }))

      statements.push(
        database.insert(messages).values(rows).onConflictDoNothing({ target: messages.dedupeKey }),
      )
    }

    // 入力を先に読み、新しく発行した ID で本文を引く。再送で本文を足さなかったものには範囲も配信も足さない。
    const references = pending.flatMap((message) =>
      message.resourceScope === null ? [] : [{ messageId: message.id, ...message.resourceScope }],
    )

    if (references.length > 0) {
      statements.push(
        database.insert(scopes).select(
          database
            .select({
              messageId: messages.id,
              resourceType: sql<string>`json_extract(scope.value, '$.type')`.as("resource_type"),
              resourceId: sql<string>`json_extract(scope.value, '$.id')`.as("resource_id"),
            })
            .from(sql`json_each(${JSON.stringify(references)}) AS scope`)
            .crossJoin(messages)
            .where(eq(messages.id, sql`json_extract(scope.value, '$.messageId')`)),
        ),
      )
    }

    // 一通を複数人に届けるときは本文を一度だけ引き、宛先の数だけ本文の ID を送らずに済ませる。
    const recipients =
      single?.recipients ??
      pending.flatMap((message) =>
        message.recipients.map((recipient) => ({ messageId: message.id, ...recipient })),
      )

    const entries = sql`json_each(${JSON.stringify(recipients)}) AS recipient`

    const select = database.select({
      id: sql<string>`json_extract(recipient.value, '$.id')`.as("id"),
      messageId: messages.id,
      recipientAccountId: sql<string>`json_extract(recipient.value, '$.accountId')`.as(
        "recipient_account_id",
      ),
      deliveredAt: messages.createdAt,
      readAt: sql<null>`NULL`.as("read_at"),
      dismissedAt: sql<null>`NULL`.as("dismissed_at"),
    })

    const written = single
      ? select.from(messages).crossJoin(entries).where(eq(messages.id, single.id))
      : select
          .from(entries)
          .crossJoin(messages)
          .where(eq(messages.id, sql`json_extract(recipient.value, '$.messageId')`))

    statements.push(database.insert(deliveries).select(written.orderBy(sql`recipient.key`)))

    return statements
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
