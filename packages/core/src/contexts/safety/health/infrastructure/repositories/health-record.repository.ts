import { sql, type SQL } from "drizzle-orm"
import { healthRecordRevisions as records } from "@open-base/core/database/schema/safety/health/health"
import {
  HEALTH_RECORD_SCOPES,
  healthRecordSchema,
  type HealthRecord,
  type HealthRecordType,
} from "@open-base/core/safety/health/domain/health-command"
import type {
  HealthRecordEntity,
  HealthRecordState,
} from "@open-base/core/safety/health/domain/entities/health-record.entity"
import type { HealthHandlerContext } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 一覧の絞り込み。種類と従業員だけで、結果、意見、措置の中身では絞らない。種類は必ず決め、閲覧の記録をその種類の範囲に
 * 残す。
 */
export type HealthRecordQuery = Readonly<{
  type: HealthRecordType
  employeeId?: string
  offset: number
  limit: number
}>

type Row = Readonly<{
  record_id: string
  revision: number
  actor_account_id: string
  recorded_at: string
  snapshot_json: string
}>

const parse = (row: { snapshot_json: string }) =>
  healthRecordSchema.parse(JSON.parse(row.snapshot_json))

/** 担当者の書き込みを、資格と指定を確かめる文と閲覧の記録の一行と同じバッチに並べる。 */
function catalogContextOf(
  c: HealthHandlerContext,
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

/** 記録の中の従業員。実施の記録は持たない。 */
function employeeOf(record: HealthRecord) {
  return record.type === "stress_check_round" ? null : record.employee_id
}

/**
 * 担当者が読み書きする健康の記録の版。受け持つ範囲の種類だけを扱い、受け持たない種類は無い記録と同じく扱う。読んだ
 * 識別子と版は、返す前に閲覧の記録に残し、残せなければ返さない。
 */
export class HealthRecordRepository {
  constructor(private readonly c: HealthHandlerContext) {}

  /** 受け持つ範囲の種類の名前の一覧を、問い合わせに束縛する一つのJSONの値にする。 */
  private types() {
    return JSON.stringify(
      (Object.keys(HEALTH_RECORD_SCOPES) as HealthRecordType[]).filter((type) =>
        this.c.scopes.includes(HEALTH_RECORD_SCOPES[type]),
      ),
    )
  }

  private latest(where: SQL) {
    return sql`SELECT current.record_id AS record_id, current.revision AS revision,
        current.actor_account_id AS actor_account_id, current.recorded_at AS recorded_at,
        current.snapshot_json AS snapshot_json
      FROM ${records} current
      WHERE current.revision = (SELECT max(latest.revision) FROM ${records} latest
          WHERE latest.record_id = current.record_id)
        AND json_extract(current.snapshot_json, '$.type') IN (SELECT value FROM json_each(${this.types()}))
        AND ${where}`
  }

  /**
   * 受け持つ範囲の記録の最新の版を一覧する。種類、従業員、状態、記録した日と、誰の何の記録かを決める日だけを返し、
   * 原本、意見、措置は返さない。
   */
  async list(query: HealthRecordQuery) {
    const filters: SQL[] = [sql`json_extract(current.snapshot_json, '$.type') = ${query.type}`]
    if (query.employeeId !== undefined)
      filters.push(sql`json_extract(current.snapshot_json, '$.employee_id') = ${query.employeeId}`)
    const [result] = await this.c.db.batch<Row>([
      toD1Statement(
        this.c.db,
        sql`${this.latest(sql.join(filters, sql` AND `))}
          ORDER BY current.recorded_at DESC, current.record_id LIMIT ${query.limit} OFFSET ${query.offset}`,
      ),
      ...this.c.guards,
    ])
    if (!result) throw new Error("health_records_unavailable")
    const rows = result.results.map((row) => ({ row, record: parse(row) }))
    await this.c.db.batch([
      ...this.c.guards,
      this.c.record(
        "listed",
        HEALTH_RECORD_SCOPES[query.type],
        query.employeeId ?? null,
        rows.map(({ row, record }) => ({
          type: record.type,
          id: row.record_id,
          revision: row.revision,
        })),
      ),
    ])
    return rows.map(({ row, record }) => ({
      id: row.record_id,
      revision: row.revision,
      type: record.type,
      employee_id: employeeOf(record),
      status: record.status,
      recorded_on: record.recorded_on,
      ...(record.type === "checkup"
        ? { kind: record.kind, examined_on: record.examined_on }
        : record.type === "interview"
          ? { basis: record.basis, conducted_on: record.conducted_on }
          : record.type === "stress_check_round"
            ? { conducted_from: record.conducted_from, conducted_to: record.conducted_to }
            : { round_id: record.round_id, received_on: record.received_on }),
    }))
  }

  /**
   * 受け持つ範囲の記録のすべての版を、記録した人と時刻とともに新しい順に返す。受け持たない種類と無い記録は同じく null。
   */
  async read(id: string) {
    const [latest, history] = await this.c.db.batch<Row>([
      toD1Statement(this.c.db, this.latest(sql`current.record_id = ${id}`)),
      toD1Statement(
        this.c.db,
        sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC`,
      ),
      ...this.c.guards,
    ])
    const head = latest?.results[0]
    if (!head) return null
    const current = parse(head)
    const versions = (history?.results ?? []).map((row) => {
      const { expected_revision: _, ...snapshot } = parse(row)
      return {
        ...snapshot,
        revision: row.revision,
        actor_account_id: row.actor_account_id,
        recorded_at: row.recorded_at,
      }
    })
    await this.c.db.batch([
      ...this.c.guards,
      this.c.record("read", HEALTH_RECORD_SCOPES[current.type], employeeOf(current), [
        { type: current.type, id, revision: head.revision },
      ]),
    ])
    return { id, revision: head.revision, versions }
  }

  /** 書き込みの前に、受け持つ範囲の記録の最新の版を読む。受け持たない種類と無い記録は null。 */
  async readState(id: string): Promise<HealthRecordState | null> {
    const [result] = await this.c.db.batch<Row>([
      toD1Statement(
        this.c.db,
        sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = result?.results[0]
    if (!row) return null
    const record = parse(row)
    if (!this.c.scopes.includes(HEALTH_RECORD_SCOPES[record.type])) return null
    return { record, revision: row.revision }
  }

  /** 取り消していない実施の記録があるか。 */
  async hasOpenRound(id: string) {
    const [result] = await this.c.db.batch<{ id: string }>([
      toD1Statement(this.c.db, this.openRound(id)),
      ...this.c.guards,
    ])
    return (result?.results.length ?? 0) > 0
  }

  /** 実施の記録が取り消されていないことを、保存と同じバッチで確かめる文。 */
  requireOpenRound(id: string) {
    return batchGuard(this.c.db, sql`EXISTS (${this.openRound(id)})`)
  }

  private openRound(id: string) {
    return sql`SELECT current.record_id AS id FROM ${records} current
      WHERE current.record_id = ${id}
        AND json_extract(current.snapshot_json, '$.type') = 'stress_check_round'
        AND json_extract(current.snapshot_json, '$.status') = 'recorded'
        AND current.revision = (SELECT max(latest.revision) FROM ${records} latest
          WHERE latest.record_id = current.record_id)`
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。記録が無ければ 0 と比べる。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`coalesce((SELECT max(${records.revision}) FROM ${records}
        WHERE ${records.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /** 同じ冪等キーで記録した版。 */
  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(catalogContextOf(this.c, []), records, {
      id,
      key,
      compare: "latest",
    })
    return replay ? { snapshot: parse(replay), revision: replay.revision } : null
  }

  /** 版を足し、同じバッチで閲覧の記録に識別子と版を残す。 */
  save(record: HealthRecordEntity, key: string, references: readonly D1PreparedStatement[]) {
    const snapshot = record.snapshot
    const next = snapshot.expected_revision + 1
    return saveCatalogRevision(
      catalogContextOf(this.c, [
        this.c.record("recorded", HEALTH_RECORD_SCOPES[snapshot.type], employeeOf(snapshot), [
          { type: snapshot.type, id: snapshot.id, revision: next },
        ]),
      ]),
      { table: records, target: "health_record" },
      { command: snapshot, key, references },
    )
  }
}
