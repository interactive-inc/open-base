import { sql } from "drizzle-orm"
import { accidentRevisions as accidents } from "@open-base/core/database/schema/safety/accident/accidents"
import {
  accidentSchema,
  type Accident,
} from "@open-base/core/safety/accident/domain/accident-command"
import type { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: accidents, target: "accident" }
const parse = (row: { snapshot_json: string }) =>
  accidentSchema.parse(JSON.parse(row.snapshot_json))

/** 労働災害の記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class AccidentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。従業員で絞れる。状況の文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      employeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { employeeId, ...page } = query
    return readCatalogRevisions<Accident>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          employeeId === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, accidents, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const [state] = await this.readStates([id])
    return state ?? null
  }

  /** 指した記録の最新の版。無い記録は返さない。 */
  async readStates(ids: readonly string[]) {
    const [rows] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT current.revision AS revision, current.snapshot_json AS snapshot_json
          FROM ${accidents} current
          WHERE current.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
            AND current.revision = (SELECT max(latest.revision) FROM ${accidents} latest
              WHERE latest.record_id = current.record_id)`,
      ),
      ...this.c.guards,
    ])
    return (rows?.results ?? []).map((row) => ({ accident: parse(row), revision: row.revision }))
  }

  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${accidents.revision}) FROM ${accidents}
        WHERE ${accidents.recordId} = ${id}) = ${revision}`,
    )
  }

  save(accident: AccidentEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: accident.snapshot, key, references })
  }
}
