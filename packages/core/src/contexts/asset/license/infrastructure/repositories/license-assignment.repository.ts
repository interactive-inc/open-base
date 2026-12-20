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
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: assignments, target: "license_assignment" }
const parse = (row: { snapshot_json: string }) =>
  licenseAssignmentSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 回収していない割当。版1があり、版2が無い。 */
const unrevoked = (alias: string) => {
  const held = sql.identifier(alias)
  return sql`${held}.revision = 1 AND NOT EXISTS (
    SELECT 1 FROM ${assignments} revoked WHERE revoked.record_id = ${held}.record_id AND revoked.revision = 2)`
}

export type LicenseAssignmentQuery = CatalogQuery &
  Readonly<{ license_id?: string; employee_id?: string; active?: boolean }>

export class LicenseAssignmentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 契約か従業員で絞る。`active` は回収していない割当だけを返す。 */
  list(query: LicenseAssignmentQuery) {
    const conditions: SQL[] = []
    if (query.license_id !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json,'$.license_id')=${query.license_id}`)
    if (query.employee_id !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json,'$.employee_id')=${query.employee_id}`)
    if (query.active === true) conditions.push(unrevoked("current"))
    return readCatalogRevisions<LicenseAssignmentSnapshot>(
      this.c,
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
    const { replay, current } = await loadCatalogRevision(this.c, assignments, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 割り当てる前に、契約の最新版、回収していない割当の数、同じ従業員の割当の有無を一度に読む。 */
  async usage(licenseId: string, employeeId: string): Promise<LicenseSeatUsage> {
    const { db, guards } = this.c
    const [license, assigned, held] = await db.batch<Record<string, unknown>>([
      toD1Statement(
        db,
        sql`SELECT snapshot_json FROM ${licenses} WHERE record_id = ${licenseId}
          ORDER BY revision DESC LIMIT 1`,
      ),
      toD1Statement(
        db,
        sql`SELECT count(*) AS assigned FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') = ${licenseId} AND ${unrevoked("held")}`,
      ),
      toD1Statement(
        db,
        sql`SELECT count(*) AS held FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') = ${licenseId}
            AND json_extract(held.snapshot_json, '$.employee_id') = ${employeeId} AND ${unrevoked("held")}`,
      ),
      ...guards,
    ])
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
    if (unique.length === 0) return new Map()
    const { db, guards } = this.c
    const [result] = await db.batch<{ license_id: string; assigned: number }>([
      toD1Statement(
        db,
        sql`SELECT json_extract(held.snapshot_json, '$.license_id') AS license_id, count(*) AS assigned
          FROM ${assignments} held
          WHERE json_extract(held.snapshot_json, '$.license_id') IN (SELECT value FROM json_each(${JSON.stringify(unique)}))
            AND ${unrevoked("held")}
          GROUP BY 1`,
      ),
      ...guards,
    ])
    return new Map((result?.results ?? []).map((row) => [row.license_id, Number(row.assigned)]))
  }

  save(
    assignment: LicenseAssignmentEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return saveCatalogRevision(this.c, storage, { command: assignment.snapshot, key, references })
  }
  /** 割当を回収の版も含めて全ての版ごと消し、消したことを同じバッチで監査に残す。消した割当の席は空く。 */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.c, storage, command)
  }
}
