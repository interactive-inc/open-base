import { employeeReferences } from "@open-base/core/app/collection/domain/policies/employee-references.policy"
import type { AppDefinition } from "@open-base/core/app/collection/domain/definitions/collection.definition"
import type { AppMigration } from "@open-base/core/app/collection/domain/definitions/command.definition"
import { recordValues } from "@open-base/core/app/collection/domain/definitions/collection.definition"
import type { AppRow } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import { migrateRecords } from "@open-base/core/app/collection/domain/policies/migrate-records.policy"
import { projectFields } from "@open-base/core/app/collection/infrastructure/repositories/project-record"
import {
  collectionEmployeeLinks,
  collectionMigrationRows,
  collectionRecordLinks,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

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
  const [organizationId, appId] = scope
  const predicate = sql`organization_id=${organizationId} AND app_id=${appId}`
  const rows = await toD1Statement(
    db,
    sql`SELECT collection_id,record_id,revision,state,owner_id,values_json FROM ${collectionRecords} WHERE ${predicate}`,
  ).all<Stored>()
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
    toD1Statement(db, sql`DELETE FROM ${collectionRecordLinks} WHERE ${predicate}`),
    toD1Statement(db, sql`DELETE FROM ${collectionEmployeeLinks} WHERE ${predicate}`),
    toD1Statement(db, sql`DELETE FROM ${collectionValues} WHERE ${predicate}`),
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
      toD1Statement(
        db,
        sql`INSERT INTO ${collectionMigrationRows}
 SELECT ${organizationId},${appId},${sequence},value->>'$.snapshot.row.collectionId',value->>'$.snapshot.row.recordId',value->'$.snapshot' FROM json_each(${json})`,
      ),
      toD1Statement(
        db,
        sql`UPDATE ${collectionRecords} AS r SET revision=revision+1,version=${version},sequence=${sequence},values_json=x.value->'$.snapshot.row.values',owner_id=x.value->>'$.snapshot.row.owner'
 FROM json_each(${json}) x WHERE r.organization_id=${organizationId} AND r.app_id=${appId} AND r.collection_id=x.value->>'$.snapshot.row.collectionId' AND r.record_id=x.value->>'$.snapshot.row.recordId'`,
      ),
    )
  }
  for (const json of chunks) {
    const base = sql`SELECT ${organizationId},${appId},x.value->>'$.snapshot.row.collectionId',x.value->>'$.snapshot.row.recordId',${version},v.value->>0,v.value->>1,v.value->>2`
    statements.push(
      toD1Statement(
        db,
        sql`INSERT INTO ${collectionValues} ${base},v.value->>3 FROM json_each(${json}) x,json_each(x.value,'$.values') v`,
      ),
      toD1Statement(
        db,
        sql`INSERT INTO ${collectionRecordLinks} ${base},v.value->>3 FROM json_each(${json}) x,json_each(x.value,'$.links') v`,
      ),
      toD1Statement(
        db,
        sql`INSERT INTO ${collectionEmployeeLinks} ${base} FROM json_each(${json}) x,json_each(x.value,'$.employees') v`,
      ),
    )
  }
  statements.push(
    toD1Statement(
      db,
      sql`SELECT CASE WHEN
 (SELECT count(*) FROM ${collectionRecords} WHERE ${predicate} AND sequence=${sequence})=${converted.length}
 THEN 1 ELSE json_extract('{}','migration_count_mismatch') END`,
    ),
  )
  return statements
}
