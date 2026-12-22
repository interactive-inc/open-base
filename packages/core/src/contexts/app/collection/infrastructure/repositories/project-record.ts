import type { AppRow } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import type { CollectionDefinition } from "@open-base/core/app/collection/lib/collection-fields"
import {
  collectionEmployeeLinks,
  collectionRecordLinks,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export function projectFields(collection: CollectionDefinition, row: AppRow) {
  const values = [],
    employees = [],
    links = []
  for (const field of collection.fields) {
    const value = row.values[field.id]
    if (value === undefined) continue
    if (value === null) {
      values.push([field.id, "null", null, null])
      continue
    }
    const claim =
      field.unique === "permanent" || (field.unique === "active" && row.state === "active")
        ? JSON.stringify(value)
        : null
    values.push([field.id, JSON.stringify(value), typeof value === "number" ? value : null, claim])
    const list = Array.isArray(value) ? value : [value]
    for (const entry of list.entries()) {
      if (field.kind === "employee") employees.push([field.id, entry[0], entry[1]])
      if (field.kind === "record") links.push([field.id, entry[0], field.target, entry[1]])
    }
  }
  return { values, employees, links }
}

export function projectRecord(
  db: D1Database,
  scope: readonly string[],
  version: number,
  sequence: number,
  collection: CollectionDefinition,
  row: AppRow,
  now: number,
) {
  const organizationId = scope[0]
  const appId = scope[1]
  const collectionId = row.collectionId
  const recordId = row.recordId
  const source = projectFields(collection, row)
  const values = source.values
  const employees = source.employees
  const links = source.links
  const predicate = sql`organization_id=${organizationId} AND app_id=${appId} AND collection_id=${collectionId} AND record_id=${recordId}`
  const key = sql`${organizationId},${appId},${collectionId},${recordId},${version}`
  return [
    toD1Statement(db, sql`DELETE FROM ${collectionRecordLinks} WHERE ${predicate}`),
    toD1Statement(db, sql`DELETE FROM ${collectionEmployeeLinks} WHERE ${predicate}`),
    toD1Statement(db, sql`DELETE FROM ${collectionValues} WHERE ${predicate}`),
    toD1Statement(
      db,
      sql`INSERT INTO ${collectionRecords}(organization_id,app_id,collection_id,record_id,version,revision,sequence,owner_id,state,values_json,created_at,ended_at)
 VALUES(${key},${row.revision},${sequence},${row.owner},${row.state},${JSON.stringify(row.values)},${now},${row.state === "active" ? null : now}) ON CONFLICT(organization_id,app_id,collection_id,record_id)
 DO UPDATE SET version=excluded.version,revision=excluded.revision,sequence=excluded.sequence,
 owner_id=excluded.owner_id,state=excluded.state,values_json=excluded.values_json,ended_at=excluded.ended_at`,
    ),
    toD1Statement(
      db,
      sql`INSERT INTO ${collectionValues} SELECT ${key},value->>0,value->>1,value->>2,value->>3 FROM json_each(${JSON.stringify(values)})`,
    ),
    toD1Statement(
      db,
      sql`INSERT INTO ${collectionRecordLinks} SELECT ${key},value->>0,value->>1,value->>2,value->>3 FROM json_each(${JSON.stringify(links)})`,
    ),
    toD1Statement(
      db,
      sql`INSERT INTO ${collectionEmployeeLinks} SELECT ${key},value->>0,value->>1,value->>2 FROM json_each(${JSON.stringify(employees)})`,
    ),
  ]
}
