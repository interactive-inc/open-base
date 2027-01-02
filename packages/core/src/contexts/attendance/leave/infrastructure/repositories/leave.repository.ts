import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { leaveCatalogRevisions } from "@open-base/core/database/schema/attendance/leave"
import { LeaveEntity } from "@open-base/core/attendance/leave/domain/entities/leave.entity"
import { LeaveChangeValue } from "@open-base/core/attendance/leave/domain/values/leave-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: leaveCatalogRevisions, target: "leave" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.string().regex(/^\S{1,128}$/),
  business_date: z.iso.date(),
  time_zone: z.string(),
  command: z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    retirement: z
      .strictObject({
        employment_id: z.string().regex(/^\S{1,128}$/),
        terminated_employment_id: z.string().regex(/^\S{1,128}$/),
        verified_on: z.iso.date(),
      })
      .optional(),
    reason: z.string(),
    action: z.enum(["notify", "reschedule", "take", "cancel", "correct"]),
    starts_at: z.string(),
    ends_at: z.string(),
    category: z.enum(["annual", "special", "other"]),
    reference: z.string().optional(),
    deduction: z
      .strictObject({
        grant_id: z.uuid().lowercase(),
        grant_revision: z.number().int().positive(),
        unit: z.enum(["day", "hour"]),
        amount: z.number().multipleOf(0.5).positive().max(100000),
      })
      .optional(),
  }),
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
  status: z.enum(["notified", "taken", "cancelled"]),
})

export class LeaveRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.business_date')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId}`,
      },
      query,
    )
  }

  /** 照合用。理由、根拠やアカウントの情報を含む原文を返さない。 */
  async register(query: CatalogQuery, employeeId: string) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${employeeId}`,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.command.category')=${search}`,
      },
      query,
    )

    return rows.map((row) => {
      const leave = new LeaveEntity({
        version: new LeaveChangeValue(row.command),
        employeeId: row.employee_id,
        timeZone: row.time_zone,
      })

      return {
        id: leave.id,
        revision: leave.revision,
        employee_id: leave.employeeId,
        status: leave.status,
        business_date: leave.businessDate,
        time_zone: leave.timeZone,
        category: leave.version.category,
        starts_at: leave.version.starts_at,
        ends_at: leave.version.ends_at,
        deduction: leave.version.deduction ?? null,
        retirement: leave.version.retirement ?? null,
        reconciliation:
          leave.status !== "taken"
            ? "not_taken"
            : !leave.version.deduction
              ? "unlinked"
              : leave.quantityFits
                ? "linked"
                : "quantity_mismatch",
      }
    })
  }

  async load(id: string, key: string, employeeId: string) {
    const loaded = await this.c.var.revisions.loadEmployee(
      storage.table,
      employeeId,
      id,
      key,
      (value) => this.restore(value),
    )

    return { replay: loaded.replay?.snapshot ?? null, latest: loaded.previous }
  }

  save(leave: LeaveEntity, key: string, references?: ReadonlyArray<D1PreparedStatement>) {
    return this.c.var.revisions.save(storage, { command: this.toRow(leave), key, references })
  }

  private toRow(leave: LeaveEntity): z.infer<typeof rowSchema> {
    return {
      id: leave.id,
      expected_revision: leave.version.expected_revision,
      employee_id: leave.employeeId,
      business_date: leave.businessDate,
      time_zone: leave.timeZone,
      command: leave.version,
      starts_at: leave.version.starts_at,
      ends_at: leave.version.ends_at,
      status: leave.status,
    }
  }

  /** 保存したJSONから休暇の版を組み立てる。状態と業務日は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const leave = new LeaveEntity({
      version: new LeaveChangeValue(row.command),
      employeeId: row.employee_id,
      timeZone: row.time_zone,
    })

    if (leave.status !== row.status || leave.businessDate !== row.business_date) {
      throw new Error("inconsistent leave")
    }

    return leave
  }
}
