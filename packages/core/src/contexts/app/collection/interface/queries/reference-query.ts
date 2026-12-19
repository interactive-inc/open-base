import type { z } from "zod"
import type { appSearch } from "@/contexts/app/collection/domain/definitions/search.definition"
import type {
  AppDefinition,
  CollectionDefinition,
} from "@/contexts/app/collection/domain/definitions/collection.definition"
import type { CalendarDate } from "@/contexts/company/kernel/domain/definitions/calendar-date.definition"
import { activeEmployeeNames } from "@/contexts/company/workforce/interface/queries/active-employee-names"

type Props = {
  definition: AppDefinition
  collection: CollectionDefinition
  query: z.infer<typeof appSearch>
  employeeDate?: CalendarDate | null
  manager: boolean
}
const link =
  "l.organization_id=r.organization_id AND l.app_id=r.app_id AND l.collection_id=r.collection_id AND l.record_id=r.record_id AND l.field_id=?"
export function referenceQuery({ definition, collection, query, employeeDate, manager }: Props) {
  const selections: string[] = [],
    selectArgs: string[] = [],
    filters: string[] = [],
    filterArgs: string[] = []

  let order = "",
    directory = false
  const joins: string[] = [],
    joinArgs: string[] = []
  const seen = new Set<string>()
  for (const { field, display, contains, order: direction } of query.references ?? []) {
    const spec = collection.fields.find((f) => f.id === field)
    if (!spec || (!manager && spec.visibility === "managers")) return null
    if (seen.has(field) || (direction && (query.sort || order || spec.many))) return null
    seen.add(field)
    let from: string, column: string
    const parameters = [field]
    if (spec.kind === "employee") {
      if (!employeeDate || display !== "official_name") return null
      directory = true
      column = "d.official_name"
      from =
        " FROM collection_employee_links l JOIN app_directory d ON d.organization_id=l.organization_id AND d.id=l.employee_id WHERE " +
        link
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
      column = "json_extract(v.scalar,'$')"
      from =
        ` FROM collection_record_links l JOIN collection_records t ON t.organization_id=l.organization_id AND t.app_id=l.app_id AND t.collection_id=l.target_id AND t.record_id=l.target_record_id AND t.state='active'
 JOIN collection_values v ON v.organization_id=t.organization_id AND v.app_id=t.app_id AND v.collection_id=t.collection_id AND v.record_id=t.record_id WHERE ` +
        link +
        " AND v.field_id=?"
      parameters.push(display)
    }
    // 単一参照の表示、検索、並べ替えで同じ結合結果を使う。別名は内部の連番に限る。
    if (!spec.many) {
      const n = seen.size
      const l = "link" + n,
        t = "target" + n,
        v = "display" + n
      const employee = spec.kind === "employee"
      const table = employee ? "collection_employee_links" : "collection_record_links"
      joins.push(
        `LEFT JOIN ${table} ${l} ON ${l}.organization_id=r.organization_id AND ${l}.app_id=r.app_id AND ${l}.collection_id=r.collection_id AND ${l}.record_id=r.record_id AND ${l}.field_id=? AND ${l}.ordinal=0`,
      )
      joinArgs.push(...parameters)
      if (employee) {
        joins.push(
          `LEFT JOIN app_directory ${v} ON ${v}.organization_id=${l}.organization_id AND ${v}.id=${l}.employee_id`,
        )
        column = v + ".official_name"
      } else {
        joins.push(`LEFT JOIN collection_records ${t} ON ${t}.organization_id=${l}.organization_id AND ${t}.app_id=${l}.app_id AND ${t}.collection_id=${l}.target_id AND ${t}.record_id=${l}.target_record_id AND ${t}.state='active'
       LEFT JOIN collection_values ${v} ON ${v}.organization_id=${t}.organization_id AND ${v}.app_id=${t}.app_id AND ${v}.collection_id=${t}.collection_id AND ${v}.record_id=${t}.record_id AND ${v}.field_id=?`)
        column = "json_extract(" + v + ".scalar,'$')"
      }
      selections.push(
        "?,CASE WHEN " + column + " IS NULL THEN json_array() ELSE json_array(" + column + ") END",
      )
      selectArgs.push(field)
      if (contains) {
        filters.push("instr(" + column + ",?)>0")
        filterArgs.push(contains)
      }
      if (direction)
        order = column + (direction === "desc" ? " DESC" : " ASC") + " NULLS LAST,r.record_id"
      continue
    }
    selections.push(
      "?,(SELECT json_group_array(display_value) FROM (SELECT " +
        column +
        " AS display_value" +
        from +
        " ORDER BY l.ordinal))",
    )
    selectArgs.push(field, ...parameters)
    if (contains) {
      filters.push("EXISTS (SELECT 1" + from + " AND instr(" + column + ",?)>0)")
      filterArgs.push(...parameters, contains)
    }
  }
  return {
    prefix: directory ? activeEmployeeNames() : "",
    prefixArgs: directory && employeeDate ? [employeeDate] : [],
    select: "json_object(" + selections.join(",") + ")",
    selectArgs,
    filters,
    filterArgs,
    order,
    joins: joins.join(" "),
    joinArgs,
  }
}
