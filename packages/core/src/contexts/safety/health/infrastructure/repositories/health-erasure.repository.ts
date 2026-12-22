import { ConflictError } from "@open-base/core/lib/errors"
import { type HealthRecordType } from "@open-base/core/safety/health/lib/health-record-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  healthErasures as erasures,
  healthRecordRevisions as records,
} from "@open-base/core/database/schema/safety/health/health"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 消去を求めた要求の文脈。合成側が個人情報の請求の対応を記録する人と要求から作る。 */
export type HealthErasureAccess = Readonly<{
  guards: ReadonlyArray<D1PreparedStatement>
  accountId: string
  requestId: string
  now: Date
}>

/** 消去の候補。従業員の記録ごとの最新の版、種類、最後の版を記録した日。 */
type HealthErasureCandidate = Readonly<{
  id: string
  type: HealthRecordType
  revision: number
  lastRecordedOn: string
}>

/** 消す記録。保存の最後の日はドメインが規則の版で求める。 */
type HealthErasureTarget = HealthErasureCandidate & Readonly<{ retainUntil: string }>

/**
 * 保存の期間を過ぎた健康の記録の消去。消去の行を足し、同じバッチで記録のすべての版を消す。消去の行が無い記録の削除と、
 * 保存の最後の日を過ぎていない記録の消去の行はtriggerが拒否する。消したことは閲覧の記録に識別子と版だけで残す。
 */
export class HealthErasureRepository {
  constructor(private readonly c: Context) {}

  /** 従業員の健康の記録を、記録ごとの最新の版と最後の版を記録した日で返す。中身は返さない。 */
  async readCandidates(
    employeeId: string,
    access: HealthErasureAccess,
  ): Promise<HealthErasureCandidate[]> {
    const result = (
      await this.c.env.DB.batch<{
        id: string
        type: HealthRecordType
        revision: number
        last_recorded_on: string
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.record_id AS id, json_extract(current.snapshot_json, '$.type') AS type,
            current.revision AS revision,
            (SELECT max(json_extract(every.snapshot_json, '$.recorded_on')) FROM ${records} every
              WHERE every.record_id = current.record_id) AS last_recorded_on
          FROM ${records} current
          WHERE json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}
            AND current.revision = (SELECT max(latest.revision) FROM ${records} latest
              WHERE latest.record_id = current.record_id)
          ORDER BY current.record_id`,
        ),
        ...access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("health_erasure_unavailable")
    }

    return result.results.map((row) => ({
      id: row.id,
      type: row.type,
      revision: row.revision,
      lastRecordedOn: row.last_recorded_on,
    }))
  }

  /**
   * 消去の行を足して記録の版を消す。読んだ版が保存の時にも最新であることを同じバッチで確かめ、間に版が足されていれば
   * すべてを取り消して競合を返す。
   */
  async erase(
    targets: ReadonlyArray<HealthErasureTarget>,
    input: Readonly<{ employeeId: string; privacyActionId: string; today: string }>,
    access: HealthErasureAccess,
  ) {
    const statements = targets.flatMap((target) => [
      batchGuard(
        this.c.env.DB,
        sql`(SELECT max(${records.revision}) FROM ${records}
          WHERE ${records.recordId} = ${target.id}) = ${target.revision}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${erasures} (record_id, record_type, employee_id, privacy_action_id, retain_until,
          erased_on, actor_account_id, request_id, erased_at)
          VALUES (${target.id}, ${target.type}, ${input.employeeId}, ${input.privacyActionId},
          ${target.retainUntil}, ${input.today}, ${access.accountId}, ${access.requestId},
          ${access.now.toISOString()})`,
      ),
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${records} WHERE record_id = ${target.id}`),
    ])

    const event = new HealthAccessEventRepository(this.c).prepare({
      accountId: access.accountId,
      requestId: access.requestId,
      occurredAt: access.now,
      action: "erased",
      outcome: "succeeded",
      scope: null,
      subjectEmployeeId: input.employeeId,
      records: targets.map((target) => ({
        type: target.type,
        id: target.id,
        revision: target.revision,
      })),
    })

    try {
      await this.c.env.DB.batch([...access.guards, ...statements, event])

      return { erased: targets.length }
    } catch (error) {
      if (
        error instanceof Error &&
        /malformed JSON|catalog_revision_conflict/i.test(error.message)
      ) {
        return new ConflictError("catalog_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
