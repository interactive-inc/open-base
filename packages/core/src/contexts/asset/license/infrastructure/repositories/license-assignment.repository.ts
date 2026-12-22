import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  licenseAssignmentRevisions as assignments,
  licenseRevisions as licenses,
} from "@open-base/core/database/schema/asset/license/licenses"
import { licenseSnapshotSchema } from "@open-base/core/asset/license/domain/entities/license.entity"
import {
  licenseAssignmentSnapshotSchema,
  type LicenseAssignmentEntity,
  type LicenseAssignmentSnapshot,
  type LicenseSeatUsage,
} from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: assignments, target: null }
const parse = (row: { snapshot_json: string }) =>
  licenseAssignmentSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 回収していない割当。版1があり、版2が無い。 */
const unrevoked = (alias: string) => {
  const held = sql.identifier(alias)
  return sql`${held}.revision = 1 AND NOT EXISTS (
    SELECT 1 FROM ${assignments} revoked WHERE revoked.record_id = ${held}.record_id AND revoked.revision = 2)`
}

type LicenseAssignmentQuery = CatalogQuery &
  Readonly<{ license_id?: string; employee_id?: string; active?: boolean }>

export class LicenseAssignmentRepository {
  static revisionOf(entity: LicenseAssignmentEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      license_id: entity.licenseId,
      employee_id: entity.employeeId,
      assigned_on: entity.assignedOn,
      revoked_on: entity.revokedOn,
      assigned_by: entity.assignedBy,
      revoked_by: entity.revokedBy,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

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
      conditions.push(unrevoked("current"))
    }

    return this.c.var.revisions.read<LicenseAssignmentSnapshot>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 割り当てる前に、契約の最新版、回収していない割当の数、同じ従業員の割当の有無を一度に読む。 */
  async usage(licenseId: string, employeeId: string): Promise<LicenseSeatUsage> {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${licenses} WHERE record_id = ${licenseId}
          ORDER BY revision DESC LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS assigned FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') = ${licenseId} AND ${unrevoked("held")}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS held FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') = ${licenseId}
            AND json_extract(held.snapshot_json, '$.employee_id') = ${employeeId} AND ${unrevoked("held")}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const license = batch2[0]
    const assigned = batch2[1]
    const held = batch2[2]
    const row = license?.results[0] as { snapshot_json: string } | undefined

    return {
      license: row ? licenseSnapshotSchema.parse(JSON.parse(row.snapshot_json)) : null,
      assigned: Number(assigned?.results[0]?.assigned ?? 0),
      held: Number(held?.results[0]?.held ?? 0) > 0,
    }
  }

  /** 契約ごとの、回収していない割当の数。 */
  async countActive(licenseIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const unique = [...new Set(licenseIds)]

    if (unique.length === 0) {
      return new Map()
    }

    const result = (
      await this.c.env.DB.batch<{ license_id: string; assigned: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT json_extract(held.snapshot_json, '$.license_id') AS license_id, count(*) AS assigned
          FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') IN (SELECT value FROM json_each(${JSON.stringify(unique)}))
            AND ${unrevoked("held")}
          GROUP BY 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return new Map((result?.results ?? []).map((row) => [row.license_id, Number(row.assigned)]))
  }

  save(
    assignment: LicenseAssignmentEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return this.c.var.revisions.save(storage, {
      command: LicenseAssignmentRepository.revisionOf(assignment),
      key,
      references,
    })
  }
  /** 割当を回収の版も含めて全ての版ごと消す。消した割当の席は空く。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
