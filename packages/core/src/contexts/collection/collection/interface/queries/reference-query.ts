import { sql, type SQL } from "drizzle-orm"
import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import type { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { ActiveEmployeeNames } from "@open-base/core/company/workforce/interface/queries/active-employee-names"
import {
  collectionEmployeeLinks,
  collectionRecordLinks,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/collection/collection"

type Props = {
  definition: AppDefinitionValue
  collection: CollectionDefinitionValue
  query: Readonly<{
    references?:
      | readonly Readonly<{
          field: string
          display: string
          contains?: string | undefined
          order?: "asc" | "desc" | undefined
        }>[]
      | undefined
    sort?: Readonly<{ field: string }> | undefined
  }>
  employeeDate?: CalendarDate | null
  manager: boolean
}

export class ReferenceQuery {
  private link(field: string) {
    return sql`l.organization_id=r.organization_id AND l.app_id=r.app_id AND l.collection_id=r.collection_id AND l.record_id=r.record_id AND l.field_id=${field}`
  }

  execute(props: Props) {
    const selections: SQL[] = [],
      filters: SQL[] = []

    let order: SQL | null = null,
      directory = false

    const joins: SQL[] = []
    const seen = new Set<string>()

    for (const item of props.query.references ?? []) {
      const spec = props.collection.findField(item.field)

      if (!spec || (!props.manager && spec.visibility === "managers")) {
        return null
      }

      if (seen.has(item.field) || (item.order && (props.query.sort || order || spec.many))) {
        return null
      }

      seen.add(item.field)

      let from: SQL, column: SQL

      if (spec.kind === "employee") {
        if (!props.employeeDate || item.display !== "official_name") {
          return null
        }

        directory = true
        column = sql`d.official_name`
        from = sql` FROM ${collectionEmployeeLinks} l JOIN app_directory d ON d.organization_id=l.organization_id AND d.id=l.employee_id WHERE ${this.link(item.field)}`
      } else {
        const target = props.definition.collections.find((c) => c.id === spec.target)
        const label = target?.findField(item.display)

        if (
          !target ||
          !label ||
          label.many ||
          !["text", "number", "date"].includes(label.kind) ||
          (!props.manager && (target.access !== "members" || label.visibility !== "members"))
        ) {
          return null
        }

        column = sql`json_extract(v.scalar,'$')`

        from = sql` FROM ${collectionRecordLinks} l JOIN ${collectionRecords} t ON t.organization_id=l.organization_id AND t.app_id=l.app_id AND t.collection_id=l.target_id AND t.record_id=l.target_record_id AND t.state='active'
 JOIN ${collectionValues} v ON v.organization_id=t.organization_id AND v.app_id=t.app_id AND v.collection_id=t.collection_id AND v.record_id=t.record_id WHERE ${this.link(item.field)} AND v.field_id=${item.display}`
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
          sql`LEFT JOIN ${table} ${l} ON ${l}.organization_id=r.organization_id AND ${l}.app_id=r.app_id AND ${l}.collection_id=r.collection_id AND ${l}.record_id=r.record_id AND ${l}.field_id=${item.field} AND ${l}.ordinal=0`,
        )

        if (employee) {
          joins.push(
            sql`LEFT JOIN app_directory ${v} ON ${v}.organization_id=${l}.organization_id AND ${v}.id=${l}.employee_id`,
          )

          column = sql`${v}.official_name`
        } else {
          joins.push(sql`LEFT JOIN ${collectionRecords} ${t} ON ${t}.organization_id=${l}.organization_id AND ${t}.app_id=${l}.app_id AND ${t}.collection_id=${l}.target_id AND ${t}.record_id=${l}.target_record_id AND ${t}.state='active'
       LEFT JOIN ${collectionValues} ${v} ON ${v}.organization_id=${t}.organization_id AND ${v}.app_id=${t}.app_id AND ${v}.collection_id=${t}.collection_id AND ${v}.record_id=${t}.record_id AND ${v}.field_id=${item.display}`)

          column = sql`json_extract(${v}.scalar,'$')`
        }

        selections.push(
          sql`${item.field},CASE WHEN ${column} IS NULL THEN json_array() ELSE json_array(${column}) END`,
        )

        if (item.contains) {
          filters.push(sql`instr(${column},${item.contains})>0`)
        }

        if (item.order) {
          order = sql`${column} ${item.order === "desc" ? sql`DESC` : sql`ASC`} NULLS LAST,r.record_id`
        }

        continue
      }

      selections.push(
        sql`${item.field},(SELECT json_group_array(display_value) FROM (SELECT ${column} AS display_value${from} ORDER BY l.ordinal))`,
      )

      if (item.contains) {
        filters.push(sql`EXISTS (SELECT 1${from} AND instr(${column},${item.contains})>0)`)
      }
    }

    return {
      prefix:
        directory && props.employeeDate
          ? new ActiveEmployeeNames().execute({ businessDate: props.employeeDate })
          : sql``,
      select: sql`json_object(${sql.join(selections, sql`,`)})`,
      filters,
      order,
      joins: sql.join(joins, sql` `),
    }
  }
}
