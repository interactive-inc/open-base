import { employeeReferences } from "@/contexts/app/collection/domain/policies/employee-references.policy"
import type { AppDefinition } from "@/contexts/app/collection/domain/definitions/collection.definition"
import type { AppMigration } from "@/contexts/app/collection/domain/definitions/command.definition"
import { recordValues } from "@/contexts/app/collection/domain/definitions/collection.definition"
import type { AppRow } from "@/contexts/app/collection/domain/entities/app-change.entity"
import { migrateRecords } from "@/contexts/app/collection/domain/policies/migrate-records.policy"
import { projectFields } from "@/contexts/app/collection/infrastructure/repositories/project-record"

type Props = {
  db: D1Database
  scope: string[]
  sequence: number
  version: number
  previous: AppDefinition
  definition: AppDefinition
  plan: AppMigration
  canReferenceEmployees: (ids: readonly string[]) => Promise<boolean>
}
type Stored = {
  collection_id: string
  record_id: string
  revision: number
  state: AppRow["state"]
  owner_id: string | null
  values_json: string
}

export async function prepareMigration({
  db,
  scope,
  sequence,
  version,
  previous,
  definition,
  plan,
  canReferenceEmployees,
}: Props) {
  const predicate = "organization_id=? AND app_id=?"
  const rows = await db
    .prepare(
      "SELECT collection_id,record_id,revision,state,owner_id,values_json FROM collection_records WHERE " +
        predicate,
    )
    .bind(...scope)
    .all<Stored>()
  const converted = migrateRecords(
    previous,
    definition,
    plan,
    rows.results.map((r) => ({
      collectionId: r.collection_id,
      recordId: r.record_id,
      revision: r.revision,
      state: r.state,
      owner: r.owner_id,
      values: recordValues.parse(JSON.parse(r.values_json)),
    })),
  )
  if (!converted) return null
  const statements = [
    db.prepare("DELETE FROM collection_record_links WHERE " + predicate).bind(...scope),
    db.prepare("DELETE FROM collection_employee_links WHERE " + predicate).bind(...scope),
    db.prepare("DELETE FROM collection_values WHERE " + predicate).bind(...scope),
  ]
  // 全件の競合検査と確定は一つの batch。束縛する JSON は小さく分割する。
  const chunks: string[] = []
  let chunk: string[] = [],
    size = 0
  const employees = new Set<string>()
  for (const row of converted) {
    const collection = definition.collections.find((c) => c.id === row.collectionId)
    if (!collection) return null
    if (row.state === "active")
      for (const id of employeeReferences(collection, row)) employees.add(id)
    const item = JSON.stringify({ snapshot: { version, row }, ...projectFields(collection, row) })
    if (size + item.length > 250000 && chunk.length) {
      chunks.push("[" + chunk.join(",") + "]")
      chunk = []
      size = 0
    }
    chunk.push(item)
    size += item.length
  }
  if (employees.size && !(await canReferenceEmployees([...employees]))) return null
  if (chunk.length) chunks.push("[" + chunk.join(",") + "]")
  for (const json of chunks) {
    statements.push(
      db
        .prepare(`INSERT INTO collection_migration_rows
 SELECT ?,?,?,value->>'$.snapshot.row.collectionId',value->>'$.snapshot.row.recordId',value->'$.snapshot' FROM json_each(?)`)
        .bind(...scope, sequence, json),
      db
        .prepare(`UPDATE collection_records AS r SET revision=revision+1,version=?,sequence=?,values_json=x.value->'$.snapshot.row.values',owner_id=x.value->>'$.snapshot.row.owner'
 FROM json_each(?) x WHERE r.organization_id=? AND r.app_id=? AND r.collection_id=x.value->>'$.snapshot.row.collectionId' AND r.record_id=x.value->>'$.snapshot.row.recordId'`)
        .bind(version, sequence, json, ...scope),
    )
  }
  for (const json of chunks) {
    const base =
      " SELECT ?,?,x.value->>'$.snapshot.row.collectionId',x.value->>'$.snapshot.row.recordId',?,v.value->>0,v.value->>1,v.value->>2"
    statements.push(
      db
        .prepare(
          "INSERT INTO collection_values" +
            base +
            ",v.value->>3 FROM json_each(?) x,json_each(x.value,'$.values') v",
        )
        .bind(...scope, version, json),
      db
        .prepare(
          "INSERT INTO collection_record_links" +
            base +
            ",v.value->>3 FROM json_each(?) x,json_each(x.value,'$.links') v",
        )
        .bind(...scope, version, json),
      db
        .prepare(
          "INSERT INTO collection_employee_links" +
            base +
            " FROM json_each(?) x,json_each(x.value,'$.employees') v",
        )
        .bind(...scope, version, json),
    )
  }
  statements.push(
    db
      .prepare(`SELECT CASE WHEN
 (SELECT count(*) FROM collection_records WHERE organization_id=? AND app_id=? AND sequence=?)=?
 THEN 1 ELSE json_extract('{}','migration_count_mismatch') END`)
      .bind(...scope, sequence, converted.length),
  )
  return statements
}
