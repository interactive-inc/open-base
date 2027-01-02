import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  leaveCatalogRevisions as leaves,
  leaveGrantRevisions as grants,
} from "@open-base/core/database/schema/attendance/leave"
import type { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"
import { LeaveGrantEntity } from "@open-base/core/attendance/leave/domain/entities/leave-grant.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { ConflictError } from "@open-base/core/lib/errors"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { calendarDate, groupBy } from "@open-base/core/lib/utils"

const storage = { table: grants, target: "leave_grant" }
const rowSchema = z.object({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  employee_id: z.string().regex(/^\S{1,128}$/),
  category: z.enum(["annual", "special", "other"]),
  unit: z.enum(["day", "hour"]),
  amount: z.number().multipleOf(0.5).min(0).max(100000),
  granted_on: z.iso.date(),
  expires_on: z.iso.date(),
  carryover: z
    .strictObject({
      limit: z.number().multipleOf(0.5).positive().max(100000),
      expires_on: z.iso.date(),
    })
    .nullable(),
  annual_basis: z
    .strictObject({
      kind: z.enum(["statutory", "additional"]),
      base_date: z.iso.date(),
      hourly: z
        .strictObject({
          hours_per_day: z.number().int().positive().max(24),
          allocated_hours: z.number().int().positive().max(120),
          agreement: z.string().trim().min(1).max(200),
        })
        .optional(),
    })
    .optional(),
  policy_version: z.string().trim().min(1).max(100),
  reference: z.string().trim().min(1).max(200),
  time_zone: z.string(),
})

/** 付与の正本は付与の版。消化は休暇の最新版に残る取得と訂正だけで、別の残高表には転記しない。 */
export class LeaveGrantRepository {
  constructor(private readonly c: Context) {}

  async list(query: CatalogQuery & Readonly<{ employeeId: string; on?: string }>) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json,'$.employee_id') = ${query.employeeId}`,
      },
      query,
    )

    if (query.history || rows.length === 0) {
      return rows
    }

    // 新しい付与への振替もある。消化と同じバッチで、同じ条件のページを識別子と版の組で照合する。
    const versions = JSON.stringify(rows.map((row) => [row.id, row.revision]))

    const changed = toD1Statement(
      this.c.env.DB,
      sql`SELECT 1 WHERE (SELECT json_group_array(json_array(record_id, revision)) FROM (
        SELECT record_id, max(revision) AS revision FROM ${grants}
        WHERE json_extract(snapshot_json, '$.employee_id')=${query.employeeId}
        ${query.id ? sql`AND record_id=${query.id}` : sql``}
        GROUP BY record_id ORDER BY record_id LIMIT ${query.limit} OFFSET ${query.offset}
      )) <> ${versions}`,
    )

    const charges = groupBy(
      await this.deductions(
        rows.map((row) => row.id),
        changed,
      ),
      (charge) => charge.grant_id,
    )

    const evidence = [...charges.values()].flat().filter((charge) => charge.current)

    await this.c.var.revisions.access.disclose(
      "leave",
      evidence.map((charge) => ({ id: charge.record_id, revision: charge.revision })),
    )

    return rows.map((row) => {
      const grant = new LeaveGrantEntity(
        rowSchema.parse({ ...row, expected_revision: row.revision - 1 }),
      )

      const on =
        query.on ?? calendarDate(this.c.var.revisions.access.now.toISOString(), grant.time_zone)

      const uses = (charges.get(row.id) ?? []).filter((charge) => charge.current)
      const balance = grant.balance(on, uses)

      if (!balance) {
        throw new ConflictError("leave_grant_changed")
      }

      const deductions = uses.map((use) => ({
        id: use.record_id,
        revision: use.revision,
        grant_revision: use.grant_revision,
        starts_at: use.starts_at,
        ends_at: use.ends_at,
        unit: use.unit,
        amount: use.amount,
        included: calendarDate(use.starts_at, grant.time_zone) <= on,
      }))

      return { ...row, balance, deductions }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(grants, { id, key, compare: "latest" })

    return {
      latest: loaded.current
        ? new LeaveGrantEntity(rowSchema.parse(JSON.parse(loaded.current.snapshot_json)))
        : null,
      replay: loaded.replay
        ? new LeaveGrantEntity(rowSchema.parse(JSON.parse(loaded.replay.snapshot_json)))
        : null,
    }
  }

  async save(grant: LeaveGrantEntity, key: string) {
    const charges = await this.deductions([grant.id])

    if (
      !grant.balance(
        grant.expires_on,
        charges.filter((charge) => charge.current),
      )
    ) {
      return new ConflictError("leave_grant_already_used")
    }

    return this.c.var.revisions.save(storage, {
      command: grant,
      key,
      references: [this.unchanged(grant.id, grant.expected_revision, charges.length)],
    })
  }

  /** 訂正は前の取得を置き換える。本人、種類、単位、期限、付与の版、残高が合うものだけを休暇の版と一緒に記録する。 */
  async prepareDeduction(leave: LeaveEntity) {
    const use = leave.version.deduction

    if (!use) {
      return null
    }

    const grant = await this.c.var.revisions.snapshot(
      grants,
      { id: use.grant_id, revision: use.grant_revision },
      (row) => new LeaveGrantEntity(rowSchema.parse(row)),
    )

    if (!grant?.accepts(leave)) {
      return null
    }

    const charges = await this.deductions([grant.id])
    const uses = charges.filter((charge) => charge.current && charge.record_id !== leave.id)

    const balance = grant.balance(grant.expires_on, [
      ...uses,
      {
        starts_at: leave.version.starts_at,
        ends_at: leave.version.ends_at,
        unit: use.unit,
        amount: use.amount,
      },
    ])

    return balance ? this.unchanged(grant.id, grant.revision, charges.length) : null
  }

  /** 全ての消化の版を索引でまとめて取り、残高には現在も有効なものだけを使う。理由や根拠の本文は読まない。 */
  private async deductions(ids: ReadonlyArray<string>, changed?: D1PreparedStatement) {
    const result = await this.c.env.DB.batch<{
      revision: number
      grant_revision: number
      record_id: string
      grant_id: string
      current: number
      starts_at: string
      ends_at: string
      unit: "day" | "hour"
      amount: number
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT charge.record_id, charge.revision,
        json_extract(charge.snapshot_json,'$.command.deduction.grant_revision') AS grant_revision,
        json_extract(charge.snapshot_json,'$.command.deduction.grant_id') AS grant_id,
        charge.revision = (SELECT max(newer.revision) FROM ${leaves} newer WHERE newer.record_id=charge.record_id) AS current,
        json_extract(charge.snapshot_json,'$.starts_at') AS starts_at,
        json_extract(charge.snapshot_json,'$.ends_at') AS ends_at,
        json_extract(charge.snapshot_json,'$.command.deduction.unit') AS unit,
        json_extract(charge.snapshot_json,'$.command.deduction.amount') AS amount
        FROM ${leaves} charge INDEXED BY leave_deductions
        WHERE json_extract(charge.snapshot_json,'$.command.deduction.grant_id') IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
      ),
      ...(changed ? [changed] : []),
      ...this.c.var.revisions.access.guards,
    ])

    if (!result[0]) {
      throw new ConflictError("leave_grant_unavailable")
    }

    if (changed && result[1]?.results.length !== 0) {
      throw new ConflictError("leave_grant_changed")
    }

    return result[0].results
  }

  /** 版の表は追記専用。消化を新たに記録すると必ず行数が増えるので、集計と保存の間の取り合いを検出できる。 */
  private unchanged(id: string, revision: number, charges: number) {
    return batchGuard(
      this.c.env.DB,
      sql`
      (SELECT coalesce(max(revision),0) FROM ${grants} WHERE record_id=${id}) = ${revision}
      AND (SELECT count(*) FROM ${leaves} INDEXED BY leave_deductions
        WHERE json_extract(snapshot_json,'$.command.deduction.grant_id')=${id})=${charges}`,
    )
  }
}
