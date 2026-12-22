import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import {
  announcementAcknowledgments,
  announcementReminders,
  announcementRevisions,
} from "@open-base/core/database/schema/knowledge/announcement/announcements"
import {
  announcementSnapshotSchema,
  type AnnouncementEntity,
  type AnnouncementSnapshot,
} from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: announcementRevisions, target: null }
const parse = (row: { snapshot_json: string }) =>
  announcementSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 一覧を読む人。告知を管理する人はすべての版を読み、それ以外は自分が対象者の掲載中の告知だけを読む。 */
type AnnouncementViewer = Readonly<{ employeeId: string; manages: boolean; today: string }>

export class AnnouncementRepository {
  constructor(private readonly c: Context) {}

  /**
   * 告知を一覧する。`pending` は自分が対象者で、最新の本文の版をまだ確認していない掲載中の告知に絞る。
   * 対象者の一覧は返さず、管理する人には人数だけを返す。対象者には対象の指定と記録の項目も返さない。
   */
  async list(query: CatalogQuery & { pending: boolean }, viewer: AnnouncementViewer) {
    const current = alias(announcementRevisions, "current")
    const head = alias(announcementRevisions, "head")
    const ack = announcementAcknowledgments

    const addressed = sql`(
      ${current.revision} = (SELECT max(${head.revision}) FROM ${announcementRevisions} ${head} WHERE ${head.recordId} = ${current.recordId})
      AND json_extract(${current.snapshotJson}, '$.status') = 'published'
      AND json_extract(${current.snapshotJson}, '$.published_on') <= ${viewer.today}
      AND json_extract(${current.snapshotJson}, '$.ends_on') >= ${viewer.today}
      AND EXISTS (SELECT 1 FROM json_each(${current.snapshotJson}, '$.recipients') recipient
        WHERE json_extract(recipient.value, '$.employee_id') = ${viewer.employeeId}))`

    const pending = sql`(json_extract(${current.snapshotJson}, '$.requires_acknowledgment') = 1
      AND NOT EXISTS (SELECT 1 FROM ${ack} WHERE ${ack.announcementId} = ${current.recordId}
        AND ${ack.contentRevision} = json_extract(${current.snapshotJson}, '$.content_revision')
        AND ${ack.employeeId} = ${viewer.employeeId}))`

    const rows = await this.c.var.revisions.read<AnnouncementSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(${current.snapshotJson}, '$.title')), lower(${search})) > 0
            OR instr(lower(json_extract(${current.snapshotJson}, '$.body')), lower(${search})) > 0`,
        scope: query.pending
          ? sql`${addressed} AND ${pending}`
          : viewer.manages
            ? undefined
            : addressed,
      },
      query,
    )

    const mine = await this.acknowledgedAt(rows, viewer.employeeId)

    return rows.map((row) => {
      const recipients = row.recipients
      const audience = row.audience
      const reason = row.reason
      const change = row.change
      const actor_account_id = row.actor_account_id
      const request_id = row.request_id

      const content = omitKeys(row, [
        "recipients",
        "audience",
        "reason",
        "change",
        "actor_account_id",
        "request_id",
      ])

      const recipient = recipients?.some((item) => item.employee_id === viewer.employeeId) ?? false

      const acknowledged_at = recipient
        ? (mine.get(`${row.id}:${row.content_revision}`) ?? null)
        : null

      return viewer.manages
        ? {
            ...content,
            audience,
            reason,
            change,
            actor_account_id,
            request_id,
            recipient_count: recipients?.length ?? 0,
            acknowledged_at,
          }
        : { ...content, acknowledged_at }
    })
  }

  /** 一覧に出した告知のうち、自分が確認した本文の版と日時。 */
  private async acknowledgedAt(rows: ReadonlyArray<{ id: string }>, employeeId: string) {
    const ids = [...new Set(rows.map((row) => row.id))]

    if (!ids.length) {
      return new Map<string, string>()
    }

    const ack = announcementAcknowledgments

    const result = (
      await this.c.env.DB.batch<{
        announcement_id: string
        content_revision: number
        acknowledged_at: string
      }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({
              announcement_id: ack.announcementId,
              content_revision: ack.contentRevision,
              acknowledged_at: ack.acknowledgedAt,
            })
            .from(ack)
            .where(
              and(
                eq(ack.employeeId, employeeId),
                sql`${ack.announcementId} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
              ),
            ),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return new Map(
      (result?.results ?? []).map((row) => [
        `${row.announcement_id}:${row.content_revision}`,
        row.acknowledged_at,
      ]),
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(announcementRevisions, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 最新の版。確認と未確認の人への通知の前に読む。 */
  async latest(id: string) {
    const table = announcementRevisions

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string; revision: number }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: table.revision, snapshot_json: table.snapshotJson })
            .from(table)
            .where(eq(table.recordId, id))
            .orderBy(desc(table.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { snapshot: parse(row), revision: row.revision } : null
  }

  /** 版を足す。掲載と本文の訂正では、対象者への通知を同じバッチで送る。 */
  async save(announcement: AnnouncementEntity, key: string) {
    const acknowledged =
      announcement.notification === "amended"
        ? await new AnnouncementAcknowledgmentRepository(this.c).list(announcement.id)
        : []

    const publication = announcement.publication(acknowledged)

    const notifications =
      publication === null
        ? []
        : new AnnouncementNotificationAdapter(this.c).notify(
            this.c.var.revisions.access.now,
            publication,
          )

    if (notifications instanceof ApplicationError) {
      return notifications
    }

    const command = {
      id: announcement.id,
      expected_revision: announcement.baseRevision,
      title: announcement.title,
      body: announcement.body,
      audience: announcement.audience,
      ends_on: announcement.endsOn,
      requires_acknowledgment: announcement.requiresAcknowledgment,
      change: announcement.change,
      status: announcement.status,
      published_on: announcement.publishedOn,
      content_revision: announcement.contentRevision,
      recipients: announcement.recipients,
      ...(announcement.reason === undefined ? {} : { reason: announcement.reason }),
    }

    return this.c.var.revisions.save(storage, { command, key, references: notifications })
  }

  /** 告知を全ての版ごと消す。確認と、未確認の人に知らせた記録も同じバッチで先に消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      dependents: [announcementAcknowledgments, announcementReminders].map((table) =>
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${table} WHERE ${table.announcementId} = ${command.id}`,
        ),
      ),
    })
  }
}
