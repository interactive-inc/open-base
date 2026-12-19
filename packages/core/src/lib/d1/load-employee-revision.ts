import type { CatalogStorageContext } from "@/lib/d1/catalog-storage"

export async function loadEmployeeRevision<T>(
  context: CatalogStorageContext,
  table: string,
  employeeId: string,
  id: string,
  key: string,
  decode: (value: unknown) => T,
) {
  const { db, guards, accountId } = context
  const [replay, latest] = await db.batch<{
    snapshot_json: string
    revision: number
    recorded_at: string
  }>([
    db
      .prepare(
        `SELECT revision,snapshot_json,recorded_at FROM ${table} WHERE actor_account_id=? AND idempotency_key=? AND json_extract(snapshot_json,'$.employee_id')=?`,
      )
      .bind(accountId, key, employeeId),
    db
      .prepare(
        `SELECT revision,snapshot_json,recorded_at FROM ${table} WHERE record_id=? AND json_extract(snapshot_json,'$.employee_id')=? ORDER BY revision DESC LIMIT 1`,
      )
      .bind(id, employeeId),
    ...guards,
  ])
  const saved = replay?.results[0],
    current = latest?.results[0]
  return {
    replay: saved
      ? { snapshot: decode(JSON.parse(saved.snapshot_json)), revision: saved.revision }
      : null,
    previous: current ? decode(JSON.parse(current.snapshot_json)) : null,
    recordedAt: current?.recorded_at,
  }
}
