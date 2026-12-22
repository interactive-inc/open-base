import { UnavailableError } from "@open-base/core/lib/errors"
import {
  healthRecordRules,
  type HealthRecord,
  type HealthRecordType,
} from "@open-base/core/safety/health/lib/health-record-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { healthRecordRevisions as records } from "@open-base/core/database/schema/safety/health/health"
import type {
  HealthRecordEntity,
  HealthRecordState,
} from "@open-base/core/safety/health/domain/entities/health-record.entity"
import type { HealthHandlerContext } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type {
  HealthRecordSealContext,
  HealthRecordSealer,
} from "@open-base/core/safety/health/interface/ports/health-record-sealer"
import { openRecord } from "@open-base/core/lib/crypto/open-record"
import { sealRecord } from "@open-base/core/lib/crypto/seal-record"

type HealthRecordAccess = Omit<HealthHandlerContext, "db"> & HealthRecordSealContext

/**
 * 一覧の絞り込み。種類と従業員だけで、結果、意見、措置の中身では絞らない。種類は必ず決め、閲覧の記録をその種類の範囲に
 * 残す。
 */
type HealthRecordQuery = Readonly<{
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

/**
 * 暗号化する項目。理由、医師が異常の所見があると診断したか、医師の意見、就業上の措置。ほかの項目は一覧、版の固定、
 * 同意と実施の記録の確かめ、保存の期間のために平文で持つ。
 */
const SEALED = ["reason", "abnormal_finding", "opinion", "measure"]

/** 記録の版の暗号文を結び付ける行。 */
const bindingOf = (id: string, revision: number) => ({
  table: "health_record_revisions",
  id,
  revision,
})

/** 暗号化した項目を開けないときの失敗。鍵が無いか違うか、暗号文が変えられている。 */
const contentUnavailable = (cause?: unknown) =>
  new UnavailableError("health_record_content_unavailable", undefined, { cause })

/** 保存した版を開いて読む。開けなければ失敗を返し、平文を返さない。 */
async function openHealthRecord(
  contents: HealthRecordSealer,
  row: Readonly<{ revision: number; snapshot_json: string }>,
): Promise<HealthRecord | UnavailableError> {
  const stored = JSON.parse(row.snapshot_json) as { id?: unknown }
  if (typeof stored.id !== "string") {
    return contentUnavailable()
  }
  const opened = await openRecord(contents, stored, bindingOf(stored.id, row.revision))
  if (opened instanceof Error) {
    return contentUnavailable(opened)
  }
  const parsed = healthRecordRules.schema.safeParse(opened)
  return parsed.success ? parsed.data : contentUnavailable(parsed.error)
}

/** 一覧に使う、平文で持つ項目。暗号化した項目を開かずに読む。 */
type PlainRecord = Readonly<{
  type: HealthRecordType
  employee_id?: string
  status: "recorded" | "voided"
  recorded_on: string
  kind?: string
  examined_on?: string
  basis?: string
  conducted_on?: string
  conducted_from?: string
  conducted_to?: string
  round_id?: string
  received_on?: string
}>

/** 担当者の書き込みを、資格と指定を確かめる文と閲覧の記録の一行と同じバッチに並べる。 */
function revisionAccessOf(
  access: Omit<HealthHandlerContext, "db">,
  audit: readonly D1PreparedStatement[],
): RevisionAccess {
  return {
    guards: access.guards,
    accountId: access.accountId,
    requestId: access.requestId,
    now: access.now,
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
  constructor(private readonly c: Context) {}

  /** 受け持つ範囲の種類の名前の一覧を、問い合わせに束縛する一つのJSONの値にする。 */
  private types(access: HealthRecordAccess) {
    return JSON.stringify(
      (Object.keys(healthRecordRules.HEALTH_RECORD_SCOPES) as HealthRecordType[]).filter((type) =>
        access.scopes.includes(healthRecordRules.HEALTH_RECORD_SCOPES[type]),
      ),
    )
  }

  private latest(where: SQL, access: HealthRecordAccess) {
    return sql`SELECT current.record_id AS record_id, current.revision AS revision,
        current.actor_account_id AS actor_account_id, current.recorded_at AS recorded_at,
        current.snapshot_json AS snapshot_json
      FROM ${records} current
      WHERE current.revision = (SELECT max(latest.revision) FROM ${records} latest
          WHERE latest.record_id = current.record_id)
        AND json_extract(current.snapshot_json, '$.type') IN (SELECT value FROM json_each(${this.types(access)}))
        AND ${where}`
  }

  /**
   * 受け持つ範囲の記録の最新の版を一覧する。種類、従業員、状態、記録した日と、誰の何の記録かを決める日だけを返し、
   * 原本、意見、措置は返さない。暗号化した項目を開かない。
   */
  async list(query: HealthRecordQuery, access: HealthRecordAccess) {
    const filters: SQL[] = [sql`json_extract(current.snapshot_json, '$.type') = ${query.type}`]

    if (query.employeeId !== undefined) {
      filters.push(sql`json_extract(current.snapshot_json, '$.employee_id') = ${query.employeeId}`)
    }

    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          sql`${this.latest(sql.join(filters, sql` AND `), access)}
          ORDER BY current.recorded_at DESC, current.record_id LIMIT ${query.limit} OFFSET ${query.offset}`,
        ),
        ...access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("health_records_unavailable")
    }

    const rows = result.results.map((row) => ({
      row,
      record: JSON.parse(row.snapshot_json) as PlainRecord,
    }))

    await this.c.env.DB.batch([
      ...access.guards,
      access.record(
        "listed",
        healthRecordRules.HEALTH_RECORD_SCOPES[query.type],
        query.employeeId ?? null,
        rows.map((item) => ({
          type: item.record.type,
          id: item.row.record_id,
          revision: item.row.revision,
        })),
      ),
    ])

    return rows.map((item) => ({
      id: item.row.record_id,
      revision: item.row.revision,
      type: item.record.type,
      employee_id:
        item.record.type === "stress_check_round" ? null : (item.record.employee_id ?? null),
      status: item.record.status,
      recorded_on: item.record.recorded_on,
      ...(item.record.type === "checkup"
        ? { kind: item.record.kind, examined_on: item.record.examined_on }
        : item.record.type === "interview"
          ? { basis: item.record.basis, conducted_on: item.record.conducted_on }
          : item.record.type === "stress_check_round"
            ? { conducted_from: item.record.conducted_from, conducted_to: item.record.conducted_to }
            : { round_id: item.record.round_id, received_on: item.record.received_on }),
    }))
  }

  /**
   * 受け持つ範囲の記録のすべての版を、記録した人と時刻とともに新しい順に返す。受け持たない種類と無い記録は同じく null。
   * 暗号化した項目を開けない版があれば、閲覧の記録に残さず失敗を返す。
   */
  async read(id: string, access: HealthRecordAccess) {
    const batch2 = await this.c.env.DB.batch<Row>([
      toD1Statement(this.c.env.DB, this.latest(sql`current.record_id = ${id}`, access)),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC`,
      ),
      ...access.guards,
    ])

    const latest = batch2[0]
    const history = batch2[1]
    const head = latest?.results[0]

    if (!head) {
      return null
    }

    const current = await openHealthRecord(access.contents, head)

    if (current instanceof Error) {
      return current
    }

    const opened = await Promise.all(
      (history?.results ?? []).map(async (row) => ({
        row,
        record: await openHealthRecord(access.contents, row),
      })),
    )

    const failed = opened.find((item) => item.record instanceof Error)

    if (failed) {
      return contentUnavailable(failed.record)
    }

    const versions = opened.flatMap((item) => {
      if (item.record instanceof Error) {
        return []
      }

      const snapshot = omitKeys(item.record, ["expected_revision"])

      return [
        {
          ...snapshot,
          revision: item.row.revision,
          actor_account_id: item.row.actor_account_id,
          recorded_at: item.row.recorded_at,
        },
      ]
    })

    await this.c.env.DB.batch([
      ...access.guards,
      access.record(
        "read",
        healthRecordRules.HEALTH_RECORD_SCOPES[current.type],
        employeeOf(current),
        [{ type: current.type, id, revision: head.revision }],
      ),
    ])

    return { id, revision: head.revision, versions }
  }

  /**
   * 書き込みの前に、受け持つ範囲の記録の最新の版を読む。受け持たない種類と無い記録は null。暗号化した項目を開けなければ
   * 失敗を返す。
   */
  async readState(
    id: string,
    access: HealthRecordAccess,
  ): Promise<HealthRecordState | UnavailableError | null> {
    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...access.guards,
      ])
    )[0]

    const row = result?.results[0]

    if (!row) {
      return null
    }

    const plain = JSON.parse(row.snapshot_json) as PlainRecord

    if (!access.scopes.includes(healthRecordRules.HEALTH_RECORD_SCOPES[plain.type])) {
      return null
    }

    const record = await openHealthRecord(access.contents, row)

    if (record instanceof Error) {
      return record
    }

    return { record, revision: row.revision }
  }

  /** 取り消していない実施の記録があるか。 */
  async hasOpenRound(id: string, access: HealthRecordAccess) {
    const result = (
      await this.c.env.DB.batch<{ id: string }>([
        toD1Statement(this.c.env.DB, this.openRound(id)),
        ...access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  /** 実施の記録が取り消されていないことを、保存と同じバッチで確かめる文。 */
  requireOpenRound(id: string) {
    return batchGuard(this.c.env.DB, sql`EXISTS (${this.openRound(id)})`)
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
      this.c.env.DB,
      sql`coalesce((SELECT max(${records.revision}) FROM ${records}
        WHERE ${records.recordId} = ${id}), 0) = ${revision}`,
    )
  }

  /** 同じ冪等キーで記録した版。暗号化した項目を開けなければ失敗を返す。 */
  async load(id: string, key: string, access: HealthRecordAccess) {
    const replay = (
      await this.c.var.revisions.forActor(revisionAccessOf(access, [])).load(records, {
        id,
        key,
        compare: "latest",
      })
    ).replay

    if (!replay) {
      return null
    }

    const snapshot = await openHealthRecord(access.contents, replay)

    return snapshot instanceof Error ? snapshot : { snapshot, revision: replay.revision }
  }

  /**
   * 版を足し、同じバッチで閲覧の記録に識別子と版を残す。理由、異常の所見の有無、意見、措置を暗号化できなければ書かずに
   * `health_record_content_unavailable` を返す。
   */
  async save(
    record: HealthRecordEntity,
    key: string,
    references: readonly D1PreparedStatement[],
    access: HealthRecordAccess,
  ) {
    const snapshot = this.toRecord(record)
    const next = snapshot.expected_revision + 1
    const plain = Object.keys(snapshot).filter((name) => !SEALED.includes(name))
    const stored = await sealRecord(access.contents, snapshot, plain, bindingOf(snapshot.id, next))

    if (stored instanceof Error) {
      return contentUnavailable(stored)
    }

    const expected = JSON.stringify(snapshot)

    return this.c.var.revisions
      .forActor(
        revisionAccessOf(access, [
          access.record(
            "recorded",
            healthRecordRules.HEALTH_RECORD_SCOPES[snapshot.type],
            employeeOf(snapshot),
            [{ type: snapshot.type, id: snapshot.id, revision: next }],
          ),
        ]),
      )
      .save(
        { table: records, target: "health_record" },
        {
          command: stored as { id: string; expected_revision: number },
          key,
          references,
          same: async (prior) => {
            const opened = await openHealthRecord(access.contents, prior)

            return !(opened instanceof Error) && JSON.stringify(opened) === expected
          },
        },
      )
  }
  private toRecord(record: HealthRecordEntity): HealthRecord {
    switch (record.type) {
      case "stress_check_round":
        return healthRecordRules.schema.parse({
          conducted_from: record.conductedFrom,
          conducted_to: record.conductedTo,
          implementer: record.implementer,
          group_analysis: record.groupAnalysis,
          authority_report: record.authorityReport,
          id: record.id,
          expected_revision: record.baseRevision,
          recorded_on: record.recordedOn,
          status: record.status,
          reason: record.reason,
          type: record.type,
        })
      case "checkup":
        return healthRecordRules.schema.parse({
          employee_id: record.employeeId,
          kind: record.kind,
          examined_on: record.examinedOn,
          submitted_on: record.submittedOn,
          result: record.result,
          abnormal_finding: record.abnormalFinding,
          opinion: record.opinion,
          measure: record.measure,
          id: record.id,
          expected_revision: record.baseRevision,
          recorded_on: record.recordedOn,
          status: record.status,
          reason: record.reason,
          type: record.type,
        })
      case "interview":
        return healthRecordRules.schema.parse({
          employee_id: record.employeeId,
          basis: record.basis,
          requested_on: record.requestedOn,
          conducted_on: record.conductedOn,
          working_time: record.workingTime,
          result: record.result,
          opinion: record.opinion,
          measure: record.measure,
          id: record.id,
          expected_revision: record.baseRevision,
          recorded_on: record.recordedOn,
          status: record.status,
          reason: record.reason,
          type: record.type,
        })
      case "stress_check_result":
        return healthRecordRules.schema.parse({
          round_id: record.roundId,
          employee_id: record.employeeId,
          consent: record.consent,
          received_on: record.receivedOn,
          result: record.result,
          id: record.id,
          expected_revision: record.baseRevision,
          recorded_on: record.recordedOn,
          status: record.status,
          reason: record.reason,
          type: record.type,
        })
    }
  }
}
