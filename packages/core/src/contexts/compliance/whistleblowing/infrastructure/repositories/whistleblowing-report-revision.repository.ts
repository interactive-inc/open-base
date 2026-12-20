import { sql, type SQL } from "drizzle-orm"
import {
  whistleblowingEntries as entries,
  whistleblowingReportRevisions as revisions,
  whistleblowingReporterMessages as messages,
  whistleblowingReports as reports,
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import {
  whistleblowingReportRevisionSchema,
  type WhistleblowingKind,
  type WhistleblowingStatus,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import type { WhistleblowingReportRevisionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import type {
  WhistleblowingHandlerContext,
  WhistleblowingRecordReference,
} from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { excludedReportIds } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-exclusion-read.adapter"
import type {
  WhistleblowingContentContext,
  WhistleblowingContentSealer,
} from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"
import { openWhistleblowingEntry } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"
import { openWhistleblowingReporterMessage } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import { openWhistleblowingSubmission } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { openRecord, sealRecord } from "@open-base/core/lib/crypto/json-sealer"
import { UnavailableError } from "@open-base/core/lib/errors"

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
  contents: WhistleblowingContentSealer,
  id: string,
  row: Readonly<{ revision: number; snapshot_json: string }>,
) {
  const opened = await openRecord(
    contents,
    JSON.parse(row.snapshot_json),
    bindingOf(id, row.revision),
  )
  if (opened instanceof Error) return opened
  const parsed = whistleblowingReportRevisionSchema.safeParse(opened)
  return parsed.success ? parsed.data : new Error("whistleblowing_report_revision_invalid")
}

/** 読み取りの中に開けない値があれば返す失敗。鍵が無いか違うか、暗号文が変えられている。 */
export const contentUnavailable = (cause?: unknown) =>
  new UnavailableError("通報の中身を開けません", "whistleblowing_content_unavailable", { cause })

/**
 * 担当者の一覧の絞り込み。状態と種類だけで、通報者、名前、本文、部署、期間では絞らない。
 */
export type WhistleblowingReportQuery = Readonly<{
  status?: WhistleblowingStatus
  kind?: WhistleblowingKind
  offset: number
  limit: number
}>

/** 書き込みの前に読む、通報の今の状態。 */
export type WhistleblowingReportState = Readonly<{
  kind: WhistleblowingKind
  status: WhistleblowingStatus
  revision: number
}>

type Summary = Readonly<{
  id: string
  kind: WhistleblowingKind
  identity: "anonymous" | "named"
  received_on: string
  status: WhistleblowingStatus
  revision: number
}>

/** 担当者の読み書きを、資格と指定を確かめる文と監査の一行と同じバッチに並べる。 */
export function catalogContextOf(
  c: WhistleblowingHandlerContext,
  audit: readonly D1PreparedStatement[],
): CatalogStorageContext {
  return {
    db: c.db,
    guards: c.guards,
    accountId: c.accountId,
    requestId: c.requestId,
    now: c.now,
    disclose: async () => {},
    audit: () => audit,
  }
}

/**
 * 担当者が読む通報と、担当者が足す通報の版。受け持つ種類の通報のうち、担当者が外されていない通報だけを扱い、読んだ識別子と版を返す前に通報の監査に
 * 残す。監査に残せなければ返さない。
 */
export class WhistleblowingReportRevisionRepository {
  constructor(private readonly c: WhistleblowingHandlerContext & WhistleblowingContentContext) {}

  private summarySql(where: SQL) {
    const kinds = JSON.stringify(this.c.kinds)
    return sql`SELECT * FROM (
      SELECT report.id AS id, json_extract(report.content_json, '$.kind') AS kind,
        json_extract(report.content_json, '$.identity_type') AS identity, report.received_on AS received_on,
        coalesce((SELECT json_extract(latest.snapshot_json, '$.status') FROM ${revisions} latest
          WHERE latest.record_id = report.id ORDER BY latest.revision DESC LIMIT 1), 'received') AS status,
        coalesce((SELECT max(latest.revision) FROM ${revisions} latest WHERE latest.record_id = report.id), 0)
          AS revision
      FROM ${reports} report
      WHERE json_extract(report.content_json, '$.kind') IN (SELECT value FROM json_each(${kinds}))
        AND report.id NOT IN (${excludedReportIds(this.c.employeeId)})
    ) WHERE ${where}`
  }

  /** 受け持つ種類の通報を、受け付けた日の新しい順に一覧する。中身と通報者の情報は返さない。 */
  async list(query: WhistleblowingReportQuery) {
    const filters: SQL[] = [sql`1`]
    if (query.status !== undefined) filters.push(sql`status = ${query.status}`)
    if (query.kind !== undefined) filters.push(sql`kind = ${query.kind}`)
    const [result] = await this.c.db.batch<Summary>([
      toD1Statement(
        this.c.db,
        sql`${this.summarySql(sql.join(filters, sql` AND `))}
          ORDER BY received_on DESC, id LIMIT ${query.limit} OFFSET ${query.offset}`,
      ),
      ...this.c.guards,
    ])
    const rows = result?.results ?? []
    await this.disclose(
      "listed",
      null,
      rows.map((row) => ({ type: "report", id: row.id, revision: row.revision })),
    )
    return rows
  }

  /**
   * 受け持つ種類の通報の中身、通報者の情報、担当者の版、記録、通報者が足した情報を返す。受け持たない種類と無い通報は
   * 同じく null を返す。暗号化した中身を開けなければ、監査に残さず失敗を返す。
   */
  async read(id: string) {
    const [summary, content, history, recorded, added] = await this.c.db.batch<
      Record<string, unknown>
    >([
      toD1Statement(this.c.db, this.summarySql(sql`id = ${id}`)),
      toD1Statement(this.c.db, sql`SELECT content_json FROM ${reports} WHERE id = ${id}`),
      toD1Statement(
        this.c.db,
        sql`SELECT revision, actor_account_id, recorded_at, snapshot_json FROM ${revisions}
          WHERE record_id = ${id} ORDER BY revision DESC`,
      ),
      toD1Statement(
        this.c.db,
        sql`SELECT record_id, actor_account_id, recorded_at, snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.report_id') = ${id}
          ORDER BY json_extract(snapshot_json, '$.occurred_on'), recorded_at, record_id`,
      ),
      toD1Statement(
        this.c.db,
        sql`SELECT sequence, received_on, content_json FROM ${messages}
          WHERE report_id = ${id} ORDER BY sequence`,
      ),
      ...this.c.guards,
    ])
    const row = summary?.results[0] as Summary | undefined
    const source = content?.results[0] as { content_json: string } | undefined
    if (!row || !source) return null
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
    const submission = await openWhistleblowingSubmission(this.c.contents, id, source.content_json)
    const versions = await Promise.all(
      revisionRows.map(async ({ snapshot_json, ...metadata }) => {
        const opened = await openRevision(this.c.contents, id, { ...metadata, snapshot_json })
        if (opened instanceof Error) return opened
        const { expected_revision: _, ...snapshot } = opened
        return { ...snapshot, ...metadata }
      }),
    )
    const recordedEntries = await Promise.all(
      entryRows.map(async ({ snapshot_json, ...metadata }) => {
        const opened = await openWhistleblowingEntry(this.c.contents, {
          record_id: metadata.record_id,
          snapshot_json,
        })
        if (opened instanceof Error) return opened
        const { expected_revision: _, ...snapshot } = opened
        return { ...snapshot, ...metadata }
      }),
    )
    const reporterMessages = await Promise.all(
      messageRows.map(async ({ content_json, ...metadata }) => {
        const opened = await openWhistleblowingReporterMessage(
          this.c.contents,
          id,
          metadata.sequence,
          content_json,
        )
        return opened instanceof Error ? opened : { ...metadata, ...opened }
      }),
    )
    const failed = [submission, ...versions, ...recordedEntries, ...reporterMessages].find(
      (value) => value instanceof Error,
    )
    if (failed || submission instanceof Error) return contentUnavailable(failed)
    await this.disclose("read", id, [
      { type: "report", id, revision: row.revision },
      ...entryRows.map((entry) => ({ type: "entry" as const, id: entry.record_id, revision: 1 })),
      ...messageRows.map((message) => ({
        type: "reporter_message" as const,
        id,
        revision: message.sequence,
      })),
    ])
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
  async readState(id: string): Promise<WhistleblowingReportState | UnavailableError | null> {
    const [result, content] = await this.c.db.batch<Record<string, unknown>>([
      toD1Statement(this.c.db, this.summarySql(sql`id = ${id}`)),
      toD1Statement(this.c.db, sql`SELECT content_json FROM ${reports} WHERE id = ${id}`),
      ...this.c.guards,
    ])
    const row = result?.results[0] as Summary | undefined
    const source = content?.results[0] as { content_json: string } | undefined
    if (!row || !source) return null
    const opened = await openWhistleblowingSubmission(this.c.contents, id, source.content_json)
    if (opened instanceof Error) return contentUnavailable(opened)
    return { kind: row.kind, status: row.status, revision: row.revision }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`coalesce((SELECT max(${revisions.revision}) FROM ${revisions}
        WHERE ${revisions.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /** 同じ冪等キーで記録した版。開けなければ失敗を返す。 */
  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(catalogContextOf(this.c, []), revisions, {
      id,
      key,
      compare: "latest",
    })
    if (!replay) return null
    const snapshot = await openRevision(
      this.c.contents,
      JSON.parse(replay.snapshot_json).id,
      replay,
    )
    if (snapshot instanceof Error) return contentUnavailable(snapshot)
    return { snapshot, revision: replay.revision }
  }

  /**
   * 版を足し、同じバッチで通報の監査に識別子と版を残す。理由を暗号化できなければ書かずに
   * `whistleblowing_content_unavailable` を返す。
   */
  async save(
    revision: WhistleblowingReportRevisionEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    const { id } = revision.snapshot
    const next = revision.snapshot.expected_revision + 1
    const stored = await sealRecord(this.c.contents, revision.snapshot, PLAIN, bindingOf(id, next))
    if (stored instanceof Error) return "whistleblowing_content_unavailable" as const
    const expected = JSON.stringify(revision.snapshot)
    return saveCatalogRevision(
      catalogContextOf(this.c, [
        this.c.record("revised", id, [{ type: "report_revision", id, revision: next }]),
      ]),
      { table: revisions, target: "whistleblowing_report" },
      {
        command: stored as { id: string; expected_revision: number },
        key,
        references,
        same: async (prior) => {
          const opened = await openRevision(this.c.contents, prior.record_id, prior)
          return !(opened instanceof Error) && JSON.stringify(opened) === expected
        },
      },
    )
  }

  private async disclose(
    action: "listed" | "read",
    reportId: string | null,
    records: ReadonlyArray<WhistleblowingRecordReference>,
  ) {
    await this.c.db.batch([...this.c.guards, this.c.record(action, reportId, records)])
  }
}
