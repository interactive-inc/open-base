import { sql } from "drizzle-orm"
import type {
  CatalogRevisionTable,
  CatalogStorageContext,
} from "@open-base/core/lib/d1/catalog-storage"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"

export async function loadEmployeeRevision<T>(
  context: CatalogStorageContext,
  table: CatalogRevisionTable,
  employeeId: string,
  id: string,
  key: string,
  decode: (value: unknown) => T,
) {
  const { replay, current } = await loadCatalogRevision(context, table, {
    id,
    key,
    compare: "latest",
    owner: sql`json_extract(${table.snapshotJson}, '$.employee_id') = ${employeeId}`,
  })
  return {
    replay: replay
      ? { snapshot: decode(JSON.parse(replay.snapshot_json)), revision: replay.revision }
      : null,
    previous: current ? decode(JSON.parse(current.snapshot_json)) : null,
    recordedAt: current?.recorded_at,
  }
}
