import { FeedbackNotificationAdapter } from "@open-base/core/feedback/feedback/infrastructure/adapters/feedback-notification.adapter"
import { z } from "zod"
import { sql } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  feedbackHeads as heads,
  feedbackLabelHeads as labelHeads,
  feedbackLabelRevisions as labels,
  feedbackReplies as replies,
  feedbackRevisions as reports,
} from "@open-base/core/database/schema/feedback/feedback"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { FeedbackEntity } from "@open-base/core/feedback/feedback/domain/entities/feedback.entity"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  type: z.enum(["bug", "request", "question"]),
  title: z.string(),
  body: z.string(),
  status: z.enum(["open", "closed"]),
  label_ids: z.array(z.string()),
  reporter_account_id: z.string(),
})

/** 頁に載せる報告ごとの、報告した時刻と返信の数。 */
const threadSchema = z.strictObject({
  id: z.string(),
  reported_at: z.string(),
  reply_count: z.number(),
  last_replied_at: z.string().nullable(),
})

const labelSchema = z.strictObject({ id: z.string(), name: z.string() })

const storage = { table: reports, target: "feedback", head: heads }

type FeedbackQuery = CatalogQuery &
  Readonly<{
    type?: "bug" | "request" | "question"
    status?: "open" | "closed"
    label_id?: string
    /** この人の報告だけを返す。全員の報告を読める人が読むときは null。 */
    reporterAccountId: string | null
  }>

export class FeedbackRepository {
  constructor(private readonly c: Context) {}

  /**
   * 報告の最新の版を、報告か変更か返信が最後にあった順に返す。`history` では一つの報告の全ての版を新しい順に返す。消した
   * ラベルは返さない。
   */
  async list(query: FeedbackQuery) {
    const field = (path: string) => sql`json_extract(current.snapshot_json, ${path})`

    const conditions = [
      sql`1`,
      ...(query.reporterAccountId === null
        ? []
        : [
            sql`json_extract(current.snapshot_json, '$.reporter_account_id') = ${query.reporterAccountId}`,
          ]),
      ...(query.type ? [sql`${field("$.type")} = ${query.type}`] : []),
      ...(query.status ? [sql`${field("$.status")} = ${query.status}`] : []),
      ...(query.label_id
        ? [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.label_ids')
              WHERE value = ${query.label_id})`,
          ]
        : []),
    ]

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${field("$.title")}), lower(${search})) > 0
            OR instr(lower(${field("$.body")}), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
        order: query.history
          ? undefined
          : sql`max(current.recorded_at, coalesce((SELECT max(recorded_at) FROM ${replies}
              WHERE json_extract(snapshot_json, '$.feedback_id') = current.record_id), '')) DESC`,
      },
      query,
    )

    const details = await this.readDetails(
      rows.map((row) => row.record_id),
      rows.flatMap((row) => row.label_ids),
    )

    return rows.map((row) => {
      const thread = details.threads.get(row.record_id)

      return {
        ...omitKeys(row, ["label_ids"]),
        labels: row.label_ids.flatMap((id) => details.labels.get(id) ?? []),
        reported_at: thread?.reported_at ?? row.recorded_at,
        reply_count: thread?.reply_count ?? 0,
        last_replied_at: thread?.last_replied_at ?? null,
      }
    })
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(reports, {
      id,
      key,
      compare: "latest",
      head: heads,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 読む人に見える報告があるか。無い報告と見えない報告を分けない。 */
  async visibleReporter(id: string, reader: Readonly<{ accountId: string; canReadAll: boolean }>) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${reports} WHERE record_id = ${id} AND revision = 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    const report = row && this.restore(row)

    return report?.isVisibleTo(reader) ? report.reporterAccountId : null
  }

  /** 同じ人が出した、題も本文も種類も同じで、まだ開いている報告。 */
  async findOpenDuplicate(feedback: FeedbackEntity) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json ${this.openDuplicatesOf(feedback)} LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /** 報告の版を足す。最初の版は、同じ内容の開いた報告が同時に入っていないことを、同じバッチで確かめる。 */
  async save(feedback: FeedbackEntity, key: string) {
    const notification = feedback.statusChanged
      ? await new FeedbackNotificationAdapter(this.c).prepare({
          reporter: feedback.reporterAccountId,
          feedbackId: feedback.id,
          change: feedback.status === "closed" ? "closed" : "reopened",
          version: feedback.revision,
        })
      : []

    if (notification instanceof Error) {
      return notification
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(feedback),
      after: notification,
      key,
      references:
        feedback.revision === 1
          ? [
              batchGuard(
                this.c.env.DB,
                sql`NOT EXISTS (SELECT 1 ${this.openDuplicatesOf(feedback)})`,
              ),
            ]
          : [],
    })
  }

  /** 報告を全ての版と返信ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      dependents: [
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${replies} WHERE json_extract(snapshot_json, '$.feedback_id') = ${command.id}`,
        ),
      ],
    })
  }

  /** `FROM` から書いた、同じ内容の開いた報告の最新の版。報告した人の索引で引く。 */
  private openDuplicatesOf(feedback: FeedbackEntity) {
    return sql`FROM ${reports} AS saved JOIN ${heads} AS head
      ON head.record_id = saved.record_id AND head.revision = saved.revision
      WHERE json_extract(saved.snapshot_json, '$.reporter_account_id') = ${feedback.reporterAccountId}
        AND json_extract(saved.snapshot_json, '$.status') = 'open'
        AND json_extract(saved.snapshot_json, '$.type') = ${feedback.type}
        AND json_extract(saved.snapshot_json, '$.title') = ${feedback.title}
        AND json_extract(saved.snapshot_json, '$.body') = ${feedback.body}`
  }

  /** 頁に載せる報告の、報告した時刻と返信の数と、今あるラベルの名前を一度に読む。 */
  private async readDetails(ids: ReadonlyArray<string>, labelIds: ReadonlyArray<string>) {
    const batch = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT record_id AS id, recorded_at AS reported_at,
            (SELECT count(*) FROM ${replies}
              WHERE json_extract(snapshot_json, '$.feedback_id') = first.record_id) AS reply_count,
            (SELECT max(recorded_at) FROM ${replies}
              WHERE json_extract(snapshot_json, '$.feedback_id') = first.record_id) AS last_replied_at
          FROM ${reports} AS first
          WHERE revision = 1 AND record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT label.record_id AS id, json_extract(label.snapshot_json, '$.name') AS name
          FROM ${labelHeads} AS head JOIN ${labels} AS label
            ON label.record_id = head.record_id AND label.revision = head.revision
          WHERE head.record_id IN (SELECT value FROM json_each(${JSON.stringify(labelIds)}))`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const threads = (batch[0]?.results ?? []).map((row) => threadSchema.parse(row))
    const names = (batch[1]?.results ?? []).map((row) => labelSchema.parse(row))

    return {
      threads: new Map(threads.map((thread) => [thread.id, thread])),
      labels: new Map(names.map((label) => [label.id, label])),
    }
  }

  private toRow(feedback: FeedbackEntity): z.infer<typeof rowSchema> {
    return {
      id: feedback.id,
      expected_revision: feedback.revision - 1,
      type: feedback.type,
      title: feedback.title,
      body: feedback.body,
      status: feedback.status,
      label_ids: [...feedback.labelIds],
      reporter_account_id: feedback.reporterAccountId,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new FeedbackEntity({
      id: row.id,
      revision: row.expected_revision + 1,
      type: row.type,
      title: row.title,
      body: row.body,
      status: row.status,
      labelIds: row.label_ids,
      reporterAccountId: row.reporter_account_id,
    })
  }
}
