import type { AppRow } from "@/contexts/app/collection/domain/entities/app-change.entity"
import type { CollectionDefinition } from "@/contexts/app/collection/domain/definitions/collection.definition"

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
    for (const [ordinal, id] of list.entries()) {
      if (field.kind === "employee") employees.push([field.id, ordinal, id])
      if (field.kind === "record") links.push([field.id, ordinal, field.target, id])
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
  const key = [...scope, row.collectionId, row.recordId]
  const { values, employees, links } = projectFields(collection, row)
  const predicate = "organization_id=? AND app_id=? AND collection_id=? AND record_id=?"
  return [
    db.prepare("DELETE FROM collection_record_links WHERE " + predicate).bind(...key),
    db.prepare("DELETE FROM collection_employee_links WHERE " + predicate).bind(...key),
    db.prepare("DELETE FROM collection_values WHERE " + predicate).bind(...key),
    db
      .prepare(`INSERT INTO collection_records(organization_id,app_id,collection_id,record_id,version,revision,sequence,owner_id,state,values_json,created_at,ended_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(organization_id,app_id,collection_id,record_id)
 DO UPDATE SET version=excluded.version,revision=excluded.revision,sequence=excluded.sequence,
 owner_id=excluded.owner_id,state=excluded.state,values_json=excluded.values_json,ended_at=excluded.ended_at`)
      .bind(
        ...key,
        version,
        row.revision,
        sequence,
        row.owner,
        row.state,
        JSON.stringify(row.values),
        now,
        row.state === "active" ? null : now,
      ),
    db
      .prepare(
        `INSERT INTO collection_values SELECT ?,?,?,?,?,value->>0,value->>1,value->>2,value->>3 FROM json_each(?)`,
      )
      .bind(...key, version, JSON.stringify(values)),
    db
      .prepare(
        `INSERT INTO collection_record_links SELECT ?,?,?,?,?,value->>0,value->>1,value->>2,value->>3 FROM json_each(?)`,
      )
      .bind(...key, version, JSON.stringify(links)),
    db
      .prepare(
        `INSERT INTO collection_employee_links SELECT ?,?,?,?,?,value->>0,value->>1,value->>2 FROM json_each(?)`,
      )
      .bind(...key, version, JSON.stringify(employees)),
  ]
}
