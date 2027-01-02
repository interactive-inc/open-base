import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import {
  announcementAcknowledgments,
  announcementReminders,
  announcementRevisions,
} from "@open-base/core/database/schema/knowledge/announcement"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: announcementRevisions, target: null }

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  title: z.string(),
  body: z.string(),
  audience: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("all") }),
    z.strictObject({
      type: z.literal("organization_units"),
      position_titles: z
        .array(z.string().trim().min(1).max(200))
        .min(1)
        .max(20)
        .refine((titles) => new Set(titles).size === titles.length, "duplicate title")
        .optional(),
      organization_unit_ids: z.array(z.string()),
    }),
    z.strictObject({ type: z.literal("employees"), employee_ids: z.array(z.string()) }),
  ]),
  ends_on: z.string(),
  requires_acknowledgment: z.boolean(),
  reminder_policy: z
    .strictObject({
      max_count: z.number().int().nonnegative().optional(),
      min_interval_minutes: z.number().int().positive().optional(),
    })
    .refine(
      (policy) => policy.max_count !== undefined || policy.min_interval_minutes !== undefined,
      "missing reminder limit",
    )
    .optional(),
  change: z.strictObject({
    type: z.enum(["drafted", "revised", "published", "amended", "withdrawn"]),
  }),
  status: z.enum(["draft", "published", "withdrawn"]),
  published_on: z.iso.date().nullable(),
  content_revision: z.number().int().positive().nullable(),
  recipients: z
    .array(
      z.strictObject({
        employee_id: z.string().regex(/^\S{1,128}$/),
        account_id: z.uuid().nullable(),
      }),
    )
    .nullable(),
  reason: z.string().optional(),
})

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

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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
      const content = omitKeys(row, [
        "recipients",
        "audience",
        "reminder_policy",
        "reason",
        "change",
        "actor_account_id",
        "request_id",
      ])

      const recipient =
        row.recipients?.some((item) => item.employee_id === viewer.employeeId) ?? false

      const acknowledged_at = recipient
        ? (mine.get(`${row.id}:${row.content_revision}`) ?? null)
        : null

      return viewer.manages
        ? {
            ...content,
            audience: row.audience,
            reminder_policy: row.reminder_policy,
            reason: row.reason,
            change: row.change,
            actor_account_id: row.actor_account_id,
            request_id: row.request_id,
            recipient_count: row.recipients?.length ?? 0,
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 最新の版。確認と未確認の人への通知の前に読む。 */
  async latest(id: string) {
    const table = announcementRevisions

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ snapshot_json: table.snapshotJson })
            .from(table)
            .where(eq(table.recordId, id))
            .orderBy(desc(table.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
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
        : new AnnouncementNotificationAdapter(this.c).notify(this.c.var.revisions.access.now, {
            ...publication,
            // 消した告知と同じ識別子と版でも別の通知になるよう、保存の要求の鍵まで入れる。
            publicationKey: `${announcement.id}:${announcement.revision}:${key}`,
          })

    if (notifications instanceof ApplicationError) {
      return notifications
    }

    try {
      return await this.c.var.revisions.save(storage, {
        command: this.toRow(announcement),
        key,
        references: notifications.map((statement) => toD1Statement(this.c.env.DB, statement)),
      })
    } catch (error) {
      if (isAbortedByGuard(error, "recipient_not_found")) {
        return new ConflictError("announcement_audience_unavailable", undefined, { cause: error })
      }

      throw error
    }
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

  private toRow(announcement: AnnouncementEntity): z.infer<typeof rowSchema> {
    return {
      id: announcement.id,
      expected_revision: announcement.version.expected_revision,
      title: announcement.version.title,
      body: announcement.version.body,
      audience: announcement.version.audience,
      ends_on: announcement.version.ends_on,
      requires_acknowledgment: announcement.version.requires_acknowledgment,
      reminder_policy: announcement.version.reminder_policy,
      change: announcement.version.change,
      status: announcement.status,
      published_on: announcement.publishedOn,
      content_revision: announcement.contentRevision,
      recipients: announcement.recipients,
      reason: announcement.version.reason,
    }
  }

  /** 保存したJSONから告知の版を組み立てる。状態は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    const announcement = new AnnouncementEntity({
      version: new AnnouncementChangeValue(
        omitKeys(row, ["status", "published_on", "content_revision", "recipients"]),
      ),
      publishedOn: row.published_on,
      contentRevision: row.content_revision,
      recipients: row.recipients,
    })

    if (announcement.status !== row.status) {
      throw new Error("inconsistent announcement")
    }

    return announcement
  }
}
