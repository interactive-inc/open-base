import { z } from "zod"
import { UnavailableError } from "@open-base/core/lib/errors"
import { WhistleblowingReportRevisionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-report-revision.value"
import type { WhistleblowingReportEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-report.entity"
import type { WhistleblowingHandler } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-handler.value"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import {
  whistleblowingEntries as entries,
  whistleblowingReportRevisions as revisions,
  whistleblowingReporterMessages as messages,
  whistleblowingReports as reports,
} from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { WhistleblowingReportRevisionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-report-revision.entity"
import { WhistleblowingAccessEventRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { WhistleblowingExclusionReadAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import { WhistleblowingEntryRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"
import { WhistleblowingReporterMessageRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import { WhistleblowingReportRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const text = (max: number) => z.string().trim().min(1).max(max)

/** 担当者と、暗号化した項目を読み書きする鍵。 */
type Access = WhistleblowingHandler & Readonly<{ contents: JsonSealer }>

/** 通報の今の状態。版の無い通報は受付。 */
type WhistleblowingStatus = "received" | WhistleblowingReportRevisionEntity["status"]

/** 保存する通報の版。暗号化した項目を開いた後の形。 */
const reportRevisionRecordSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    status: z.enum(["investigating", "closed"]),
    outcome: z.enum(["corrected", "no_violation_found", "not_investigated", "other"]).nullable(),
    reason: text(3000),
  })
  .refine((value) => (value.status === "closed") === (value.outcome !== null), {
    message: "outcome only when closed",
    path: ["outcome"],
  })

/** 平文で残す項目。状態の変化と集計に使う。理由は暗号化する。 */
const PLAIN = ["id", "expected_revision", "status", "outcome"]

/** 版の暗号文を結び付ける行。 */
const bindingOf = (id: string, revision: number) => ({
  table: "whistleblowing_report_revisions",
  id,
  revision,
})

/** 保存した版を開いて読む。開けなければ失敗を返し、平文を返さない。 */
async function openRevision(
  contents: JsonSealer,
  id: string,
  row: Readonly<{ revision: number; snapshot_json: string }>,
) {
  const opened = await contents.openRecord(
    JSON.parse(row.snapshot_json),
    bindingOf(id, row.revision),
  )
  if (opened instanceof Error) {
    return opened
  }
  const parsed = reportRevisionRecordSchema.safeParse(opened)
  return parsed.success ? parsed.data : new Error("whistleblowing_report_revision_invalid")
}

/**
 * 担当者の一覧の絞り込み。状態と種類だけで、通報者、名前、本文、部署、期間では絞らない。
 */
type WhistleblowingReportQuery = Readonly<{
  status?: WhistleblowingStatus
  kind?: WhistleblowingReportEntity["kind"]
  offset: number
  limit: number
}>

/** 書き込みの前に読む、通報の今の状態。 */
type WhistleblowingReportState = Readonly<{
  kind: WhistleblowingReportEntity["kind"]
  status: WhistleblowingStatus
  revision: number
}>

type Summary = Readonly<{
  id: string
  kind: WhistleblowingReportEntity["kind"]
  identity: "anonymous" | "named"
  received_on: string
  status: WhistleblowingStatus
  revision: number
}>

/**
 * 担当者が読む通報と、担当者が足す通報の版。受け持つ種類の通報のうち、担当者が外されていない通報だけを扱い、読んだ識別子と版を返す前に通報の監査に
 * 残す。監査に残せなければ返さない。
 */
export class WhistleblowingReportRevisionRepository {
  constructor(private readonly c: Context) {}

  private summarySql(where: SQL, access: Access, includeDate = false) {
    const kinds = JSON.stringify(access.kinds)

    return sql`SELECT * FROM (
      SELECT report.id AS id, json_extract(report.content_json, '$.kind') AS kind,
        json_extract(report.content_json, '$.identity_type') AS identity, report.received_on AS received_on,
        coalesce(json_extract(latest.snapshot_json, '$.status'), 'received') AS status,
        coalesce(latest.revision, 0) AS revision
        ${includeDate ? sql`, latest.recorded_at AS revised_at` : sql``}
      FROM ${reports} report LEFT JOIN ${revisions} latest
        ON latest.record_id = report.id AND latest.revision = (
          SELECT max(prior.revision) FROM ${revisions} prior WHERE prior.record_id = report.id
        )
      WHERE json_extract(report.content_json, '$.kind') IN (SELECT value FROM json_each(${kinds}))
        AND report.id NOT IN (${WhistleblowingExclusionReadAdapter.excludedReportIds(access.employeeId)})
    ) WHERE ${where}`
  }

  /** 受け持つ種類の通報を、受け付けた日の新しい順に一覧する。中身と通報者の情報は返さない。 */
  async list(
    query: WhistleblowingReportQuery,
    access: Access,
    review?: Readonly<{ days: number; businessDateOf: (at: string) => string }>,
  ) {
    const filters: SQL[] = [sql`1`]

    if (query.status !== undefined) {
      filters.push(sql`status = ${query.status}`)
    }

    if (query.kind !== undefined) {
      filters.push(sql`kind = ${query.kind}`)
    }

    const result = (
      await this.c.env.DB.batch<Summary & { revised_at?: string | null }>([
        toD1Statement(
          this.c.env.DB,
          sql`${this.summarySql(sql.join(filters, sql` AND `), access, review !== undefined)}
          ORDER BY received_on DESC, id LIMIT ${query.limit} OFFSET ${query.offset}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []

    await this.disclose(
      "listed",
      null,
      rows.map((row) => ({ type: "report", id: row.id, revision: row.revision })),
      access,
    )

    return rows.map((row) => {
      const summary = omitKeys(row, ["revised_at"])

      if (!review || row.status !== "closed" || !row.revised_at) {
        return summary
      }

      return {
        ...summary,
        retention_review: WhistleblowingReportRevisionEntity.retentionReview(
          review.businessDateOf(row.revised_at),
          review.days,
          access.today,
        ),
      }
    })
  }

  /**
   * 受け持つ種類の通報の中身、通報者の情報、担当者の版、記録、通報者が足した情報を返す。受け持たない種類と無い通報は
   * 同じく null を返す。暗号化した中身を開けなければ、監査に残さず失敗を返す。
   */
  async read(id: string, access: Access) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(this.c.env.DB, this.summarySql(sql`id = ${id}`, access)),
      toD1Statement(this.c.env.DB, sql`SELECT content_json FROM ${reports} WHERE id = ${id}`),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT revision, actor_account_id, recorded_at, snapshot_json FROM ${revisions}
          WHERE record_id = ${id} ORDER BY revision DESC`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT record_id, actor_account_id, recorded_at, snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.report_id') = ${id}
          ORDER BY json_extract(snapshot_json, '$.occurred_on'), recorded_at, record_id`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT sequence, received_on, content_json FROM ${messages}
          WHERE report_id = ${id} ORDER BY sequence`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const summary = batch2[0]
    const content = batch2[1]
    const history = batch2[2]
    const recorded = batch2[3]
    const added = batch2[4]
    const row = summary?.results[0] as Summary | undefined
    const source = content?.results[0] as { content_json: string } | undefined

    if (!row || !source) {
      return null
    }

    const revisionRows = (history?.results ?? []) as Array<{
      revision: number
      actor_account_id: string
      recorded_at: string
      snapshot_json: string
    }>

    const entryRows = (recorded?.results ?? []) as Array<{
      record_id: string
      actor_account_id: string
      recorded_at: string
      snapshot_json: string
    }>

    const messageRows = (added?.results ?? []) as Array<{
      sequence: number
      received_on: string
      content_json: string
    }>

    const submission = await WhistleblowingReportRepository.openSubmission(
      access.contents,
      id,
      source.content_json,
    )

    const versions = await Promise.all(
      revisionRows.map(async (source) => {
        const metadata = omitKeys(source, ["snapshot_json"])

        const opened = await openRevision(access.contents, id, {
          ...metadata,
          snapshot_json: source.snapshot_json,
        })

        if (opened instanceof Error) {
          return opened
        }

        const snapshot = omitKeys(opened, ["expected_revision"])

        return { ...snapshot, ...metadata }
      }),
    )

    const recordedEntries = await Promise.all(
      entryRows.map(async (source) => {
        const metadata = omitKeys(source, ["snapshot_json"])

        const opened = await WhistleblowingEntryRepository.openEntry(access.contents, {
          record_id: metadata.record_id,
          snapshot_json: source.snapshot_json,
        })

        if (opened instanceof Error) {
          return opened
        }

        const snapshot = omitKeys(opened, ["expected_revision"])

        return { ...snapshot, ...metadata }
      }),
    )

    const reporterMessages = await Promise.all(
      messageRows.map(async (source) => {
        const metadata = omitKeys(source, ["content_json"])

        const opened = await WhistleblowingReporterMessageRepository.openMessage(
          access.contents,
          id,
          metadata.sequence,
          source.content_json,
        )

        return opened instanceof Error ? opened : { ...metadata, ...opened }
      }),
    )

    const failed = [submission, ...versions, ...recordedEntries, ...reporterMessages].find(
      (value) => value instanceof Error,
    )

    if (failed || submission instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: failed,
      })
    }

    await this.disclose(
      "read",
      id,
      [
        { type: "report", id, revision: row.revision },
        ...entryRows.map((entry) => ({ type: "entry" as const, id: entry.record_id, revision: 1 })),
        ...messageRows.map((message) => ({
          type: "reporter_message" as const,
          id,
          revision: message.sequence,
        })),
      ],
      access,
    )

    return {
      ...row,
      submission,
      revisions: versions.filter((value) => !(value instanceof Error)),
      entries: recordedEntries.filter((value) => !(value instanceof Error)),
      reporter_messages: reporterMessages.filter((value) => !(value instanceof Error)),
    }
  }

  /**
   * 書き込みの前に、受け持つ種類の通報の今の状態を読む。受け持たない種類と無い通報は null。通報の中身を今の鍵で開けること
   * も確かめ、開けなければ失敗を返す。鍵が違うまま版や記録を足し、読めない記録を混ぜないため。
   */
  async readState(
    id: string,
    access: Access,
  ): Promise<WhistleblowingReportState | UnavailableError | null> {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(this.c.env.DB, this.summarySql(sql`id = ${id}`, access)),
      toD1Statement(this.c.env.DB, sql`SELECT content_json FROM ${reports} WHERE id = ${id}`),
      ...this.c.var.revisions.access.guards,
    ])

    const result = batch2[0]
    const content = batch2[1]
    const row = result?.results[0] as Summary | undefined
    const source = content?.results[0] as { content_json: string } | undefined

    if (!row || !source) {
      return null
    }

    const opened = await WhistleblowingReportRepository.openSubmission(
      access.contents,
      id,
      source.content_json,
    )

    if (opened instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: opened,
      })
    }

    return { kind: row.kind, status: row.status, revision: row.revision }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`coalesce((SELECT max(${revisions.revision}) FROM ${revisions}
        WHERE ${revisions.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /** 同じ冪等キーで記録した版。開けなければ失敗を返す。 */
  async load(id: string, key: string, access: Access) {
    const replay = (
      await this.c.var.revisions.load(revisions, {
        id,
        key,
        compare: "latest",
      })
    ).replay

    if (!replay) {
      return null
    }

    const snapshot = await openRevision(
      access.contents,
      JSON.parse(replay.snapshot_json).id,
      replay,
    )

    if (snapshot instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: snapshot,
      })
    }

    return WhistleblowingReportRevisionEntity.from(new WhistleblowingReportRevisionValue(snapshot))
  }

  /**
   * 読んだ版が最新のままであることを確かめて版を足し、同じバッチで通報の監査に識別子と版を残す。理由を暗号化できなければ書かずに
   * `whistleblowing_content_unavailable` を返す。
   */
  async save(revision: WhistleblowingReportRevisionEntity, key: string, access: Access) {
    const stored = await access.contents.sealRecord(
      this.toRecord(revision),
      PLAIN,
      bindingOf(revision.id, revision.revision),
    )

    if (stored instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: stored,
      })
    }

    const expected = JSON.stringify(this.toRecord(revision))

    return this.c.var.revisions
      .forActor({
        ...this.c.var.revisions.access,
        audit: () => [
          new WhistleblowingAccessEventRepository(this.c).prepareAccess({
            action: "revised",
            occurredOn: access.today,
            reportId: revision.id,
            records: [{ type: "report_revision", id: revision.id, revision: revision.revision }],
          }),
        ],
      })
      .save(
        { table: revisions, target: "whistleblowing_report" },
        {
          command: stored as { id: string; expected_revision: number },
          key,
          references: [this.requireRevision(revision.id, revision.baseRevision)],
          same: async (prior) => {
            const opened = await openRevision(access.contents, prior.record_id, prior)

            return !(opened instanceof Error) && JSON.stringify(opened) === expected
          },
        },
      )
  }

  /** 監査の一行に残せる参照は1000件までなので、超える分は行を分ける。参照が無い閲覧も一行を残す。 */
  private async disclose(
    action: "listed" | "read",
    reportId: string | null,
    records: ReadonlyArray<
      Readonly<{ type: "report" | "entry" | "reporter_message"; id: string; revision: number }>
    >,
    access: Access,
  ) {
    const events = new WhistleblowingAccessEventRepository(this.c)
    const size = 1000
    const count = Math.max(1, Math.ceil(records.length / size))

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      ...Array.from({ length: count }, (_, index) =>
        events.prepareAccess({
          action,
          occurredOn: access.today,
          reportId,
          records: records.slice(index * size, (index + 1) * size),
        }),
      ),
    ])
  }

  private toRecord(entity: WhistleblowingReportRevisionEntity) {
    return {
      id: entity.id,
      expected_revision: entity.baseRevision,
      status: entity.status,
      outcome: entity.outcome,
      reason: entity.reason,
    }
  }
}
