import { sql } from "drizzle-orm"
import { accidentReportRevisions as reports } from "@open-base/core/database/schema/safety/accident/accidents"
import {
  accidentReportSchema,
  type AccidentReport,
} from "@open-base/core/safety/accident/domain/accident-command"
import type { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: reports, target: "accident_report" }
const parse = (row: { snapshot_json: string }) =>
  accidentReportSchema.parse(JSON.parse(row.snapshot_json))

/** 労働者死傷病報告を出した記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class AccidentReportRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。指す災害で絞れる。 */
  list(
    query: Readonly<{
      id?: string
      accidentId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { accidentId, ...page } = query
    return readCatalogRevisions<AccidentReport>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          accidentId === undefined
            ? undefined
            : sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.accident_ids')
                WHERE value = ${accidentId})`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, reports, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const [rows] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT revision, snapshot_json FROM ${reports}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = rows?.results[0]
    return row ? { report: parse(row), revision: row.revision } : null
  }

  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${reports.revision}) FROM ${reports}
        WHERE ${reports.recordId} = ${id}) = ${revision}`,
    )
  }

  save(report: AccidentReportEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: report.snapshot, key, references })
  }
}
