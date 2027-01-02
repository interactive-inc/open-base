import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { systemNotificationDeliveries as deliveries } from "@open-base/core/database/schema/messaging/notification"
import { NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { NotificationDeliveryEntity } from "@open-base/core/messaging/notification/domain/entities/notification-delivery.entity"
import { NotificationInboxAdapter } from "@open-base/core/messaging/notification/infrastructure/adapters/notification-inbox.adapter"
import { and, eq, isNull, lte, sql } from "drizzle-orm"

type DeliveryGuard = Readonly<{ accountId: string; statement: BatchStatement }>

type ReadAllProps = Readonly<{
  guard?: DeliveryGuard | undefined
  recipientAccountId: string
  readAt: Date
  visibleScopes?: ReadonlyArray<Readonly<{ type: string; id: string }>>
}>

/** 宛先ごとの配信の既読と非表示を保存する。扱うのは、今も有効な本人に宛てた配信だけ。 */
export class NotificationDeliveryRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 本人に宛てた、非表示にしていない配信。 */
  async find(
    id: string,
    recipientAccountId: string,
    guard?: DeliveryGuard,
  ): Promise<NotificationDeliveryEntity | null | UnavailableError> {
    try {
      if (guard && guard.accountId !== recipientAccountId) {
        return null
      }

      const delivery = await this.stored(id, recipientAccountId).get()

      return delivery === undefined || delivery.dismissedAt !== null
        ? null
        : new NotificationDeliveryEntity(delivery)
    } catch (cause) {
      return new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  /**
   * 既読か非表示を保存し、保存されている配信を返す。同時に付いた既読は、先に付いた時刻を残して成功にする。先に消されて
   * いれば `notification_not_found` を返す。応答が途切れたときは読み直し、書けていれば成功にする。
   */
  async save(
    delivery: NotificationDeliveryEntity,
    guard?: DeliveryGuard,
  ): Promise<NotificationDeliveryEntity | NotFoundError | UnavailableError> {
    if (guard && guard.accountId !== delivery.recipientAccountId) {
      return new NotFoundError("notification_not_found")
    }

    const stored = this.stored(delivery.id, delivery.recipientAccountId)

    try {
      const update = this.c.var.database
        .update(deliveries)
        .set({
          readAt: sql`coalesce(${deliveries.readAt}, ${delivery.readAt?.getTime() ?? null})`,
          dismissedAt: delivery.dismissedAt,
        })
        .where(
          and(
            eq(deliveries.id, delivery.id),
            isNull(deliveries.dismissedAt),
            new NotificationInboxAdapter(this.c).owned(delivery.recipientAccountId),
          ),
        )

      const saved =
        guard === undefined
          ? (await this.c.var.database.batch([update, stored]))[1][0]
          : (
              await this.c.var.database.batch([guard.statement, update, stored, guard.statement])
            )[2][0]

      if (saved !== undefined && delivery.isSavedAs(saved)) {
        return new NotificationDeliveryEntity(saved)
      }

      return saved === undefined || saved.dismissedAt !== null
        ? new NotFoundError("notification_not_found")
        : new UnavailableError("notification_unavailable")
    } catch (cause) {
      if (isAbortedByGuard(cause, "system_read_authorization_changed", "causes")) {
        return new UnavailableError("notification_unavailable", undefined, { cause })
      }

      const saved = await stored.get().catch(() => undefined)

      return saved !== undefined && delivery.isSavedAs(saved)
        ? new NotificationDeliveryEntity(saved)
        : new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  /**
   * 本人に宛てた未読を全て既読にし、件数を返す。始めた後に届いた通知は、時刻が同じか前でも、見ていないので未読のまま
   * 残す。一件でも書けなければ全て取り消す。
   */
  async readAll(props: ReadAllProps): Promise<number | UnavailableError> {
    if (props.guard && props.guard.accountId !== props.recipientAccountId) {
      return new UnavailableError("notification_unavailable")
    }

    const database = this.c.var.database
    // 配信は追記だけで消さないので、行の位置は届いた順に増える。`+` は、未読の索引の代わりに位置で探させないために付ける。
    const position = sql<number>`+${deliveries}.rowid`

    const unread = and(
      new NotificationInboxAdapter(this.c).visible(props),
      isNull(deliveries.readAt),
      lte(deliveries.deliveredAt, props.readAt),
    )

    try {
      const last = await database
        .select({ position: sql<number | null>`max(${position})` })
        .from(deliveries)
        .where(unread)
        .get()

      if (last === undefined || last.position === null) {
        return 0
      }

      const target = and(unread, lte(position, last.position))

      const update = database.update(deliveries).set({ readAt: props.readAt }).where(target)

      // D1 の `meta.changes` は、表に付いた trigger が書いた行も数えるので使わない。
      const count = database
        .select({
          updated: sql<number>`CASE WHEN EXISTS (SELECT 1 FROM ${deliveries} WHERE ${target})
              THEN json_extract('{}', 'notification_read_incomplete') ELSE changes() END`,
        })
        .from(sql`(SELECT 1)`)

      const result =
        props.guard === undefined
          ? (await database.batch([update, count]))[1]
          : (await database.batch([props.guard.statement, update, count, props.guard.statement]))[2]

      return result[0]?.updated ?? 0
    } catch (cause) {
      return new UnavailableError("notification_unavailable", undefined, { cause })
    }
  }

  private stored(id: string, recipientAccountId: string) {
    return this.c.var.database
      .select({
        id: deliveries.id,
        recipientAccountId: deliveries.recipientAccountId,
        deliveredAt: deliveries.deliveredAt,
        readAt: deliveries.readAt,
        dismissedAt: deliveries.dismissedAt,
      })
      .from(deliveries)
      .where(
        and(eq(deliveries.id, id), new NotificationInboxAdapter(this.c).owned(recipientAccountId)),
      )
  }
}
