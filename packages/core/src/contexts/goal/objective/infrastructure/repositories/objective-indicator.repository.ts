import { sql, type SQL } from "drizzle-orm"
import { objectiveIndicatorRevisions as indicators } from "@open-base/core/database/schema/goal/objective/objectives"
import {
  objectiveIndicatorSnapshotSchema,
  type ObjectiveIndicatorEntity,
  type ObjectiveIndicatorSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveMeasurementDefinition } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"
import { visibleObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/objective-scope-sql"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: indicators, target: "objective_indicator" }
const parse = (row: { snapshot_json: string }) =>
  objectiveIndicatorSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class ObjectiveIndicatorRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 読む人が閲覧の範囲に入る目標の指標だけを返す。`objective_id` で目標に絞る。 */
  list(query: CatalogQuery & { objective_id?: string }, viewer: ObjectiveViewer) {
    const objective = sql`json_extract(current.snapshot_json, '$.objective_id')`
    const conditions: SQL[] = [visibleObjectiveSql(objective, viewer)]
    if (query.objective_id !== undefined) conditions.push(sql`${objective} = ${query.objective_id}`)
    return readCatalogRevisions<ObjectiveIndicatorSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.definition')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, indicators, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 実績値が指す版の指標と、指標の最新の版の番号を一度に読む。 */
  async definition(id: string, revision: number): Promise<ObjectiveMeasurementDefinition> {
    const { db, guards } = this.c
    const [found, latest] = await db.batch<Record<string, unknown>>([
      toD1Statement(
        db,
        sql`SELECT snapshot_json FROM ${indicators} WHERE record_id = ${id} AND revision = ${revision}`,
      ),
      toD1Statement(
        db,
        sql`SELECT max(revision) AS revision FROM ${indicators} WHERE record_id = ${id}`,
      ),
      ...guards,
    ])
    const row = found?.results[0] as { snapshot_json: string } | undefined
    const top = latest?.results[0]?.revision
    return {
      indicator: row ? parse(row) : null,
      latestRevision: typeof top === "number" ? top : null,
    }
  }

  save(
    indicator: ObjectiveIndicatorEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return saveCatalogRevision(this.c, storage, { command: indicator.snapshot, key, references })
  }
}
