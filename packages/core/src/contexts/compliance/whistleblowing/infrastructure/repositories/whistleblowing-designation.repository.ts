import {
  whistleblowingDesignationRules,
  type WhistleblowingDesignation,
  type WhistleblowingDesignationStatus,
} from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { whistleblowingDesignationRevisions as designations } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import type {
  WhistleblowingDesignationEntity,
  WhistleblowingDesignationState,
} from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { whistleblowingApprovalRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-approval-rules"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: designations, target: "whistleblowing_designation" }
const parse = (row: { snapshot_json: string }) =>
  whistleblowingDesignationRules.whistleblowingDesignationSchema.parse(
    JSON.parse(row.snapshot_json),
  )

type WhistleblowingDesignationQuery = Readonly<{
  id?: string
  status?: WhistleblowingDesignationStatus
  history: boolean
  offset: number
  limit: number
}>

/**
 * 担当者の指定の版。指定と解除の履歴はSystemの監査に残り、通常の監査の閲覧で確かめられる。指定は通報の中身を
 * 含まない。
 */
export class WhistleblowingDesignationRepository {
  constructor(private readonly c: Context) {}

  /** 指定の版を一覧する。案の版には申請に回す本文を添える。読んだ識別子と版をSystemの監査に残す。 */
  async list(query: WhistleblowingDesignationQuery) {
    const status = query.status
    const page = omitKeys(query, ["status"])

    const rows = await this.c.var.revisions.read<WhistleblowingDesignation>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          status === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.status') = ${status}`,
      },
      page,
    )

    return rows.map((row) => ({
      ...row,
      approval_payload: whistleblowingApprovalRules.whistleblowingApprovalPayloadOf(
        row,
        row.revision,
      ),
    }))
  }

  async load(id: string, key: string) {
    const replay = (
      await this.c.var.revisions.load(designations, {
        id,
        key,
        compare: "latest",
      })
    ).replay

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 指定の最新の版と、その版を記録した人と時刻。記録が無ければ null。 */
  async readState(id: string): Promise<WhistleblowingDesignationState | null> {
    const rows = (
      await this.c.env.DB.batch<{
        revision: number
        recorded_at: string
        actor_account_id: string
        snapshot_json: string
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, recorded_at, actor_account_id, snapshot_json FROM ${designations}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    if (!row) {
      return null
    }

    return {
      designation: parse(row),
      revision: row.revision,
      recordedAt: row.recorded_at,
      actorAccountId: row.actor_account_id,
    }
  }

  /** 同じ従業員に、取り下げも解除もしていない指定があるか。 */
  async hasOpenFor(employeeId: string) {
    const rows = (
      await this.c.env.DB.batch<{ id: string }>([
        toD1Statement(this.c.env.DB, openFor(employeeId)),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (rows?.results.length ?? 0) > 0
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${designations.revision}) FROM ${designations}
        WHERE ${designations.recordId} = ${id}) = ${revision}`,
    )
  }

  /** 版を足す。前の版があれば、読んだ版が最新のままであることを同じバッチで確かめる。 */
  save(designation: WhistleblowingDesignationEntity, key: string) {
    const command = {
      id: designation.id,
      expected_revision: designation.baseRevision,
      employee_id: designation.employeeId,
      kinds: designation.kinds,
      status: designation.status,
      acknowledged_on: designation.acknowledgedOn,
      change: designation.change,
      reason: designation.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references:
        designation.baseRevision > 0
          ? [this.requireRevision(designation.id, designation.baseRevision)]
          : [],
    })
  }
}

function openFor(employeeId: string): SQL {
  return sql`SELECT current.record_id AS id FROM ${designations} current
    WHERE json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}
      AND current.revision = (SELECT max(latest.revision) FROM ${designations} latest
        WHERE latest.record_id = current.record_id)
      AND json_extract(current.snapshot_json, '$.status') NOT IN ('withdrawn', 'released')`
}
