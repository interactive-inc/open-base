import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  licenseAssignmentRevisions as assignments,
  licenseRevisions as licenses,
} from "@open-base/core/database/schema/asset/license"
import { z } from "zod"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: assignments, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  license_id: z.string(),
  employee_id: z.string(),
  assigned_on: z.string(),
  revoked_on: z.string().nullable(),
  revocation_reference: z.string().optional(),
  assigned_by: z.string().regex(/^\S{1,128}$/),
  revoked_by: z
    .string()
    .regex(/^\S{1,128}$/)
    .nullable(),
  reason: z.string().optional(),
})

/** 割り当てる前に契約の版から読む項目。席数と状態だけを使う。 */
const licenseSeatsSchema = z.object({
  id: z.uuid(),
  status: z.enum(["active", "ended"]),
  seats: z.number().int().min(1),
})

type LicenseAssignmentQuery = CatalogQuery &
  Readonly<{ license_id?: string; employee_id?: string; active?: boolean }>

export class LicenseAssignmentRepository {
  constructor(private readonly c: Context) {}

  /** 契約か従業員で絞る。`active` は回収していない割当だけを返す。 */
  list(query: LicenseAssignmentQuery) {
    const conditions: SQL[] = []

    if (query.license_id !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json,'$.license_id')=${query.license_id}`)
    }

    if (query.employee_id !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json,'$.employee_id')=${query.employee_id}`)
    }

    if (query.active === true) {
      conditions.push(this.unrevoked("current"))
    }

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json,'$.reason')),lower(${search}))>0`,
        scope: conditions.length === 0 ? undefined : sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(assignments, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 割り当てる前に、契約の最新版、回収していない割当の数、同じ従業員の割当の有無を一度に読む。 */
  async usage(licenseId: string, employeeId: string) {
    const batch = await this.c.env.DB.batch<{
      snapshot_json?: string
      assigned?: number
      held?: number
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${licenses} WHERE record_id = ${licenseId}
          ORDER BY revision DESC LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS assigned FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') = ${licenseId} AND ${this.unrevoked("held")}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS held FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') = ${licenseId}
            AND json_extract(held.snapshot_json, '$.employee_id') = ${employeeId} AND ${this.unrevoked("held")}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const license = batch[0]
    const assigned = batch[1]
    const held = batch[2]
    const json = license?.results[0]?.snapshot_json

    return {
      license: json ? licenseSeatsSchema.parse(JSON.parse(json)) : null,
      assigned: Number(assigned?.results[0]?.assigned ?? 0),
      held: Number(held?.results[0]?.held ?? 0) > 0,
    }
  }

  /** 契約ごとの、回収していない割当の数。 */
  async countActive(
    licenseIds: readonly string[],
    current?: readonly { id: string; revision: number }[],
  ): Promise<ReadonlyMap<string, number>> {
    const unique = [...new Set(licenseIds)]

    if (unique.length === 0) {
      return new Map()
    }

    const versions = current?.map((row) => [row.id, row.revision])

    const batch = await this.c.env.DB.batch<{ license_id: string; assigned: number }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(held.snapshot_json, '$.license_id') AS license_id, count(*) AS assigned
          FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') IN (SELECT value FROM json_each(${JSON.stringify(unique)}))
            AND ${this.unrevoked("held")}
          GROUP BY 1`,
      ),
      ...(versions
        ? [
            toD1Statement(
              this.c.env.DB,
              sql`SELECT 1 FROM json_each(${JSON.stringify(versions)}) wanted
          WHERE (SELECT MAX(revision) FROM ${licenses} WHERE record_id=wanted.value->>0) IS NOT (wanted.value->>1)
          LIMIT 1`,
            ),
          ]
        : []),
      ...this.c.var.revisions.access.guards,
    ])

    if (
      !batch[0]?.success ||
      (versions && !batch[1]?.success) ||
      batch.some((item) => !item.success)
    ) {
      throw new Error("license_counts_unavailable")
    }

    if (versions && batch[1]?.results.length) {
      throw new ConflictError("license_revision_conflict")
    }

    return new Map(batch[0].results.map((row) => [row.license_id, Number(row.assigned)]))
  }

  save(assignment: LicenseAssignmentEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(assignment), key })
  }

  /** 割当を回収の版も含めて全ての版ごと消す。消した割当の席は空く。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  /** 回収していない割当。版1があり、版2が無い。 */
  private unrevoked(name: string) {
    const held = sql.identifier(name)

    return sql`${held}.revision = 1 AND NOT EXISTS (
    SELECT 1 FROM ${assignments} revoked WHERE revoked.record_id = ${held}.record_id AND revoked.revision = 2)`
  }

  private toRow(assignment: LicenseAssignmentEntity): z.infer<typeof rowSchema> {
    return {
      id: assignment.id,
      expected_revision: assignment.version.expected_revision,
      license_id: assignment.version.license_id,
      employee_id: assignment.version.employee_id,
      assigned_on: assignment.version.assigned_on,
      revoked_on: assignment.version.revoked_on,
      revocation_reference: assignment.version.revocation_reference,
      assigned_by: assignment.assignedBy,
      revoked_by: assignment.revokedBy,
      reason: assignment.version.reason,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new LicenseAssignmentEntity({
      version: new LicenseAssignmentChangeValue(omitKeys(row, ["assigned_by", "revoked_by"])),
      assignedBy: row.assigned_by,
      revokedBy: row.revoked_by,
    })
  }
}
