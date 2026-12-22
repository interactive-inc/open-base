import type { AppRow } from "@open-base/core/app/collection/domain/entities/app-change.entity"
import type { CollectionDefinition } from "@open-base/core/app/collection/lib/collection-fields"

/** 一つの記録を、値、従業員の参照、記録の参照の表に入れる行へ分ける。 */
export function projectFields(collection: CollectionDefinition, row: AppRow) {
  const values = [],
    employees = [],
    links = []
  for (const field of collection.fields) {
    const value = row.values[field.id]
    if (value === undefined) {
      continue
    }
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
      if (field.kind === "employee") {
        employees.push([field.id, entry[0], entry[1]])
      }
      if (field.kind === "record") {
        links.push([field.id, entry[0], field.target, entry[1]])
      }
    }
  }
  return { values, employees, links }
}
