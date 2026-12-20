import { sql } from "drizzle-orm"
import { incidentEntries as entries } from "@open-base/core/database/schema/compliance/incident/incidents"
import {
  incidentEntryCommandSchema,
  type IncidentEntryCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import type { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: entries, target: "incident_entry" }
const parse = (row: { snapshot_json: string }) =>
  incidentEntryCommandSchema.parse(JSON.parse(row.snapshot_json))

export class IncidentEntryRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 事故の経過を一覧する。訂正された記録も残して返し、訂正は `corrects_id` で元の記録を指す。本文で検索しない。
   * 読んだ記録の識別子だけを監査に残す。
   */
  list(incidentId: string, query: Readonly<{ offset: number; limit: number }>) {
    return readCatalogRevisions<IncidentEntryCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.incident_id') = ${incidentId}`,
      },
      { ...query, history: false },
    )
  }

  /** 同じ冪等キーで記録した経過。経過は版を足さないので、同じ識別子の記録は `existing` に返す。 */
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, entries, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。 */
  async readCorrected(id: string) {
    const [target, corrections] = await this.c.db.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${entries} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.db,
        sql`SELECT snapshot_json FROM ${entries}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = target?.results[0]
    return {
      corrected: row ? parse(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  save(entry: IncidentEntryEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entry.snapshot, key, references })
  }
}
