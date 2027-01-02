import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import { whistleblowingDesignationRevisions as designations } from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { WhistleblowingDesignationEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { WhistleblowingDesignationValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-designation.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: designations, target: "whistleblowing_designation" }

/** 保存した指定の版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  kinds: z.array(
    z.enum([
      "public_interest",
      "power_harassment",
      "sexual_harassment",
      "maternity_harassment",
      "customer_harassment",
      "other",
    ]),
  ),
  status: z.enum(["proposed", "withdrawn", "designated", "release_proposed", "released"]),
  acknowledged_on: z.string().nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("proposed") }),
    z.strictObject({ type: z.literal("withdrawn") }),
    z.strictObject({
      type: z.literal("designated"),
      application_number: z.number(),
    }),
    z.strictObject({ type: z.literal("acknowledged") }),
    z.strictObject({ type: z.literal("release_proposed") }),
    z.strictObject({ type: z.literal("release_withdrawn") }),
    z.strictObject({
      type: z.literal("released"),
      application_number: z.number(),
    }),
  ]),
  reason: z.string(),
})

/** 指定の最新の版と、その版を記録した人と時刻。 */
type WhistleblowingDesignationState = Readonly<{
  designation: WhistleblowingDesignationEntity
  revision: number
  recordedAt: string
  actorAccountId: string
}>

type WhistleblowingDesignationQuery = Readonly<{
  id?: string
  status?: WhistleblowingDesignationEntity["status"]
  /** 指定された本人が、自分の指定だけを読むときの従業員。 */
  employee_id?: string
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
    const page = omitKeys(query, ["status", "employee_id"])

    const conditions = [
      query.status === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`,
      query.employee_id === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.employee_id') = ${query.employee_id}`,
    ]

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(...conditions),
      },
      page,
    )

    return rows.map((row) => ({
      ...row,
      approval_payload: WhistleblowingDesignationEntity.from(
        new WhistleblowingDesignationValue({
          id: row.id,
          expected_revision: row.revision - 1,
          employee_id: row.employee_id,
          kinds: row.kinds,
          status: row.status,
          acknowledged_on: row.acknowledged_on,
          change: row.change,
          reason: row.reason,
        }),
      ).approvalPayload,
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
      replay: replay ? this.restore(replay.snapshot_json) : null,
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
      designation: this.restore(row.snapshot_json),
      revision: row.revision,
      recordedAt: row.recorded_at,
      actorAccountId: row.actor_account_id,
    }
  }

  /** 同じ従業員に、取り下げも解除もしていない指定があるか。 */
  async hasOpenFor(employeeId: string) {
    const rows = (
      await this.c.env.DB.batch<{ id: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.record_id AS id FROM ${designations} current
            WHERE json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}
              AND current.revision = (SELECT max(latest.revision) FROM ${designations} latest
                WHERE latest.record_id = current.record_id)
              AND json_extract(current.snapshot_json, '$.status') NOT IN ('withdrawn', 'released')`,
        ),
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

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return WhistleblowingDesignationEntity.from(
      new WhistleblowingDesignationValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
