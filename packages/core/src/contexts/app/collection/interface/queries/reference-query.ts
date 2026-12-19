import type { z } from "zod"
import { sql, type SQL } from "drizzle-orm"
import type { appSearch } from "@open-base/core/app/collection/domain/definitions/search.definition"
import type {
  AppDefinition,
  CollectionDefinition,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { activeEmployeeNames } from "@open-base/core/company/workforce/interface/queries/active-employee-names"
import {
  collectionEmployeeLinks,
  collectionRecordLinks,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/app/collection/collections"

type Props = {
  definition: AppDefinition
  collection: CollectionDefinition
  query: z.infer<typeof appSearch>
  employeeDate?: CalendarDate | null
  manager: boolean
}
const link = (field: string) =>
  sql`l.organization_id=r.organization_id AND l.app_id=r.app_id AND l.collection_id=r.collection_id AND l.record_id=r.record_id AND l.field_id=${field}`
export function referenceQuery({ definition, collection, query, employeeDate, manager }: Props) {
  const selections: SQL[] = [],
    filters: SQL[] = []

  let order: SQL | null = null,
    directory = false
  const joins: SQL[] = []
  const seen = new Set<string>()
  for (const { field, display, contains, order: direction } of query.references ?? []) {
    const spec = collection.fields.find((f) => f.id === field)
    if (!spec || (!manager && spec.visibility === "managers")) return null
    if (seen.has(field) || (direction && (query.sort || order || spec.many))) return null
    seen.add(field)
    let from: SQL, column: SQL
    if (spec.kind === "employee") {
      if (!employeeDate || display !== "official_name") return null
      directory = true
      column = sql`d.official_name`
      from = sql` FROM ${collectionEmployeeLinks} l JOIN app_directory d ON d.organization_id=l.organization_id AND d.id=l.employee_id WHERE ${link(field)}`
    } else {
      const target = definition.collections.find((c) => c.id === spec.target)
      const label = target?.fields.find((f) => f.id === display)
      if (
        !target ||
        !label ||
        label.many ||
        !["text", "number", "date"].includes(label.kind) ||
        (!manager && (target.access !== "members" || label.visibility !== "members"))
      )
        return null
      column = sql`json_extract(v.scalar,'$')`
      from = sql` FROM ${collectionRecordLinks} l JOIN ${collectionRecords} t ON t.organization_id=l.organization_id AND t.app_id=l.app_id AND t.collection_id=l.target_id AND t.record_id=l.target_record_id AND t.state='active'
 JOIN ${collectionValues} v ON v.organization_id=t.organization_id AND v.app_id=t.app_id AND v.collection_id=t.collection_id AND v.record_id=t.record_id WHERE ${link(field)} AND v.field_id=${display}`
    }
    // 単一参照の表示、検索、並べ替えで同じ結合結果を使う。別名は内部の連番に限る。
    if (!spec.many) {
      const n = seen.size
      const l = sql.identifier("link" + n),
        t = sql.identifier("target" + n),
        v = sql.identifier("display" + n)
      const employee = spec.kind === "employee"
      const table = employee ? collectionEmployeeLinks : collectionRecordLinks
      joins.push(
        sql`LEFT JOIN ${table} ${l} ON ${l}.organization_id=r.organization_id AND ${l}.app_id=r.app_id AND ${l}.collection_id=r.collection_id AND ${l}.record_id=r.record_id AND ${l}.field_id=${field} AND ${l}.ordinal=0`,
      )
      if (employee) {
        joins.push(
          sql`LEFT JOIN app_directory ${v} ON ${v}.organization_id=${l}.organization_id AND ${v}.id=${l}.employee_id`,
        )
        column = sql`${v}.official_name`
      } else {
        joins.push(sql`LEFT JOIN ${collectionRecords} ${t} ON ${t}.organization_id=${l}.organization_id AND ${t}.app_id=${l}.app_id AND ${t}.collection_id=${l}.target_id AND ${t}.record_id=${l}.target_record_id AND ${t}.state='active'
       LEFT JOIN ${collectionValues} ${v} ON ${v}.organization_id=${t}.organization_id AND ${v}.app_id=${t}.app_id AND ${v}.collection_id=${t}.collection_id AND ${v}.record_id=${t}.record_id AND ${v}.field_id=${display}`)
        column = sql`json_extract(${v}.scalar,'$')`
      }
      selections.push(
        sql`${field},CASE WHEN ${column} IS NULL THEN json_array() ELSE json_array(${column}) END`,
      )
      if (contains) filters.push(sql`instr(${column},${contains})>0`)
      if (direction)
        order = sql`${column} ${direction === "desc" ? sql`DESC` : sql`ASC`} NULLS LAST,r.record_id`
      continue
    }
    selections.push(
      sql`${field},(SELECT json_group_array(display_value) FROM (SELECT ${column} AS display_value${from} ORDER BY l.ordinal))`,
    )
    if (contains) filters.push(sql`EXISTS (SELECT 1${from} AND instr(${column},${contains})>0)`)
  }
  return {
    prefix: directory && employeeDate ? activeEmployeeNames(employeeDate) : sql``,
    select: sql`json_object(${sql.join(selections, sql`,`)})`,
    filters,
    order,
    joins: sql.join(joins, sql` `),
  }
}
