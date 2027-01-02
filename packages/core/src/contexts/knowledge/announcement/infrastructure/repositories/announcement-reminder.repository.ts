import { ConflictError, UnavailableError, TooManyRequestsError } from "@open-base/core/lib/errors"
import { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, desc, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import {
  announcementAcknowledgments,
  announcementReminders,
  announcementRevisions,
} from "@open-base/core/database/schema/knowledge/announcement"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"

/** 知らせた相手の並びとして保存した形。 */
const recipientsSchema = z.array(
  z.strictObject({ employee_id: z.string().regex(/^\S{1,128}$/), account_id: z.uuid().nullable() }),
)

type AnnouncementReminder = Readonly<{
  id: string
  announcement_id: string
  revision: number
  reason: string | null
  sent_at: string
  recipients: Readonly<z.infer<typeof recipientsSchema>>
}>

type Row = Readonly<{
  id: string
  announcement_id: string
  content_revision: number
  reason: string | null
  sent_at: string
  recipients_json: string
  actor_account_id: string
}>

const table = announcementReminders
const columns = {
  id: table.id,
  announcement_id: table.announcementId,
  content_revision: table.contentRevision,
  reason: table.reason,
  sent_at: table.sentAt,
  recipients_json: table.recipientsJson,
  actor_account_id: table.actorAccountId,
}
const toReminder = (row: Row): AnnouncementReminder => ({
  id: row.id,
  announcement_id: row.announcement_id,
  revision: row.content_revision,
  reason: row.reason,
  sent_at: row.sent_at,
  recipients: recipientsSchema.parse(JSON.parse(row.recipients_json)),
})

/** 未確認の人に知らせた記録。誰が、どの版について、誰に、なぜ知らせたかを追記する。 */
export class AnnouncementReminderRepository {
  constructor(private readonly c: Context) {}

  /** 再送の記録と、同じ本文について管理者全員が送った督促の実績を同時に読む。 */
  async load(key: string, id: string, revision: number) {
    const result = await this.c.env.DB.batch<Row>([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(table)
          .where(
            and(
              eq(table.actorAccountId, this.c.var.revisions.access.accountId),
              eq(table.idempotencyKey, key),
            ),
          ),
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS sent_count, max(${table.sentAt}) AS last_sent_at FROM ${table}
            WHERE ${table.announcementId}=${id} AND ${table.contentRevision}=${revision}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const row = result[0]?.results[0]

    const history = z
      .strictObject({
        sent_count: z.number().int().nonnegative(),
        last_sent_at: z.string().nullable(),
      })
      .parse(result[1]?.results[0])

    return {
      prior: row ? toReminder(row) : null,
      count: history.sent_count,
      lastSentAt: history.last_sent_at,
    }
  }

  /** 告知に送った通知の記録。新しい順。 */
  async list(id: string) {
    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select(columns)
            .from(table)
            .where(eq(table.announcementId, id))
            .orderBy(desc(table.sentAt), desc(table.id)),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("announcement_reminders_unavailable")
    }

    return result.results.map((row) => ({
      ...toReminder(row),
      actor_account_id: row.actor_account_id,
    }))
  }

  /**
   * 通知の記録を足す。読んだ後に告知が訂正、取り下げ、終了したか、知らせる相手が確認を済ませていれば、
   * 同じバッチの検査で取り消す。通知も同じバッチで送る。
   */
  async save(
    reminder: Omit<AnnouncementReminder, "sent_at">,
    input: Readonly<{ key: string; today: string; title: string; previousCount: number }>,
  ): Promise<AnnouncementReminder | ConflictError | UnavailableError | TooManyRequestsError> {
    const notifications = new AnnouncementNotificationAdapter(this.c).notify(
      this.c.var.revisions.access.now,
      {
        kind: "reminded",
        announcementId: reminder.announcement_id,
        title: input.title,
        publicationKey: `${reminder.announcement_id}:reminder:${reminder.id}`,
        accountIds: reminder.recipients.flatMap((recipient) => recipient.account_id ?? []),
      },
    )

    if (notifications instanceof UnavailableError) {
      return notifications
    }

    const head = alias(announcementRevisions, "head")
    const latest = alias(announcementRevisions, "latest")
    const ack = announcementAcknowledgments
    const employees = JSON.stringify(reminder.recipients.map((item) => item.employee_id))

    const unchanged = batchGuard(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${announcementRevisions} ${head}
        WHERE ${head.recordId} = ${reminder.announcement_id}
          AND ${head.revision} = (SELECT max(${latest.revision}) FROM ${announcementRevisions} ${latest} WHERE ${latest.recordId} = ${reminder.announcement_id})
          AND json_extract(${head.snapshotJson}, '$.status') = 'published'
          AND json_extract(${head.snapshotJson}, '$.content_revision') = ${reminder.revision}
          AND json_extract(${head.snapshotJson}, '$.published_on') <= ${input.today}
          AND json_extract(${head.snapshotJson}, '$.ends_on') >= ${input.today})
        AND (SELECT count(*) FROM ${table} WHERE ${table.announcementId}=${reminder.announcement_id}
             AND ${table.contentRevision}=${reminder.revision})=${input.previousCount}
        AND NOT EXISTS (SELECT 1 FROM ${ack}
          WHERE ${ack.announcementId} = ${reminder.announcement_id}
            AND ${ack.contentRevision} = ${reminder.revision}
            AND ${ack.employeeId} IN (SELECT value FROM json_each(${employees})))`,
    )

    const sentAt = this.c.var.revisions.access.now.toISOString()

    const names = [
      table.id,
      table.announcementId,
      table.contentRevision,
      table.actorAccountId,
      table.requestId,
      table.idempotencyKey,
      table.sentAt,
      table.reason,
      table.recipientsJson,
    ].map((column) => sql.identifier(column.name))

    const values = [
      reminder.id,
      reminder.announcement_id,
      reminder.revision,
      this.c.var.revisions.access.accountId,
      this.c.var.revisions.access.requestId,
      input.key,
      sentAt,
      reminder.reason,
      JSON.stringify(reminder.recipients),
    ]

    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${table} (${sql.join(names, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        unchanged,
        ...notifications.map((statement) => toD1Statement(this.c.env.DB, statement)),
        insert,
      ])

      return { ...reminder, sent_at: sentAt }
    } catch (error) {
      const saved = await this.load(input.key, reminder.announcement_id, reminder.revision)

      if (saved.prior) {
        return saved.prior.announcement_id === reminder.announcement_id &&
          saved.prior.revision === reminder.revision &&
          saved.prior.reason === reminder.reason
          ? saved.prior
          : new ConflictError("idempotency_key_reused")
      }

      // 同じ本文に別の要求が先に通知した。通常の版競合として自動再実行すると二重に送ってしまう。
      if (saved.count > input.previousCount && isAbortedByGuard(error, undefined, "causes")) {
        return new TooManyRequestsError("announcement_reminder_concurrent", undefined, {
          cause: error,
        })
      }

      if (isAbortedByGuard(error, "recipient_not_found")) {
        return new ConflictError("announcement_audience_unavailable", undefined, { cause: error })
      }

      if (
        error instanceof Error &&
        /malformed JSON|announcement_reminder_rejected|constraint/i.test(error.message)
      ) {
        return new ConflictError("announcement_changed")
      }

      throw error
    }
  }
}
