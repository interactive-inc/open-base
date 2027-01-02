import { ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import { ReferenceQuery } from "@open-base/core/collection/collection/interface/queries/reference-query"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"
import {
  collectionPublications,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/collection/collection"
import { sql, type SQL } from "drizzle-orm"

type SearchOptions = Readonly<{
  actor: AppActor
  employeeDate?: CalendarDate | null
  extensionSource?: SQL | undefined
}>

type Props = Readonly<{
  query: Readonly<{
    appId: string
    collectionId: string
    standard?:
      | Readonly<{
          orderByName?: "asc" | "desc" | undefined
          name?: string | undefined
          status?: "active" | "inactive" | undefined
        }>
      | undefined
    references?:
      | readonly Readonly<{
          field: string
          display: string
          contains?: string | undefined
          order?: "asc" | "desc" | undefined
        }>[]
      | undefined
    occupancy?:
      | Readonly<{ collectionId: string; field: string; occupied?: boolean | undefined }>
      | undefined
    recordId?: string | undefined
    state: "active" | "closed" | "void"
    filters: readonly Readonly<{
      field: string
      operator: "eq" | "contains" | "gte" | "lte" | "missing" | "cleared"
      value?: string | number | boolean | undefined
    }>[]
    sort?: Readonly<{ field: string; direction: "asc" | "desc" }> | undefined
    limit: number
    offset: number
  }>
  definition: AppDefinitionValue
  version: number
}>

/** 閲覧者が読める行と項目だけを返す検索の文を、公開中の定義から組み立てる。 */
export class CompileRecordSearch {
  private match(field: string) {
    return sql`v.organization_id=r.organization_id AND v.app_id=r.app_id AND v.collection_id=r.collection_id AND v.record_id=r.record_id AND v.field_id=${field}`
  }

  constructor(private readonly options: SearchOptions) {
    Object.freeze(this)
  }
  execute(props: Props) {
    const organizationId = this.options.actor.organizationId
    const collection = props.definition.findCollection(props.query.collectionId)

    if (
      !collection ||
      (!this.options.actor.canManage &&
        ((!this.options.actor.employeeId &&
          !(this.options.actor.grant?.mode === "autonomous" && collection.access === "members")) ||
          collection.access === "managers" ||
          props.query.state === "void"))
    ) {
      return new ForbiddenError("", "forbidden")
    }

    const fields = new Map(
      collection.fields
        .filter((f) => this.options.actor.canManage || f.visibility !== "managers")
        .map((f) => [f.id, f]),
    )

    if (
      props.query.appId.startsWith("ext:") !== Boolean(this.options.extensionSource) ||
      (props.query.standard && !this.options.extensionSource)
    ) {
      return new ForbiddenError("", "forbidden")
    }

    const conditions: SQL[] = [
      sql`r.organization_id=${organizationId}`,
      sql`r.app_id=${props.query.appId}`,
      sql`r.collection_id=${collection.id}`,
      sql`r.state=${props.query.state}`,
      sql`${props.version}=(SELECT max(version) FROM ${collectionPublications} WHERE organization_id=${organizationId} AND app_id=${props.query.appId})`,
    ]

    if (
      !this.options.actor.canManage &&
      collection.access === "self" &&
      this.options.actor.employeeId
    ) {
      conditions.push(sql`r.owner_id=${this.options.actor.employeeId}`)
    }

    if (props.query.standard?.name) {
      conditions.push(sql`instr(lower(r.base_name),lower(${props.query.standard.name}))>0`)
    }

    if (props.query.standard?.status) {
      conditions.push(sql`r.base_status=${props.query.standard.status}`)
    }

    if (props.query.recordId) {
      conditions.push(sql`r.record_id=${props.query.recordId}`)
    }

    for (const item of props.query.filters) {
      const spec = fields.get(item.field)

      if (!spec) {
        return new ForbiddenError("", "forbidden")
      }

      const candidates = sql`SELECT v.record_id FROM ${collectionValues} v WHERE v.organization_id=${organizationId} AND v.app_id=${props.query.appId} AND v.collection_id=${collection.id} AND v.field_id=${item.field}`

      if (item.operator === "cleared") {
        if (item.value !== undefined) {
          return new UnprocessableError("", "invalid")
        }

        conditions.push(sql`r.record_id IN (${candidates} AND v.scalar='null')`)

        continue
      }

      if (item.operator === "missing") {
        if (item.value !== undefined) {
          return new UnprocessableError("", "invalid")
        }

        conditions.push(sql`r.record_id NOT IN (${candidates})`)

        continue
      }

      if (
        spec.many ||
        typeof item.value !==
          (spec.kind === "number" ? "number" : spec.kind === "boolean" ? "boolean" : "string") ||
        item.value === undefined
      ) {
        return new UnprocessableError("", "invalid")
      }

      let comparison: SQL

      if (item.operator === "contains") {
        if (spec.kind !== "text" || typeof item.value !== "string" || !item.value.length) {
          return new UnprocessableError("", "invalid")
        }

        comparison = sql`instr(json_extract(v.scalar,'$'),${item.value})>0`
      } else if (item.operator === "gte" || item.operator === "lte") {
        if (spec.kind !== "number" && spec.kind !== "date") {
          return new UnprocessableError("", "invalid")
        }

        const bound = typeof item.value === "number" ? item.value : JSON.stringify(item.value)
        const column = spec.kind === "number" ? sql`v.numeric_value` : sql`v.scalar`

        comparison = item.operator === "gte" ? sql`${column}>=${bound}` : sql`${column}<=${bound}`
      } else {
        comparison = sql`v.scalar=${JSON.stringify(item.value)}`
      }

      conditions.push(sql`r.record_id IN (${candidates} AND ${comparison})`)
    }

    let occupancy = sql`NULL`

    if (props.query.occupancy) {
      const source = props.definition.findCollection(props.query.occupancy.collectionId)
      const reference = source?.findField(props.query.occupancy.field)

      if (
        !reference ||
        reference.target !== collection.id ||
        reference.unique !== "active" ||
        (!this.options.actor.canManage &&
          (source?.access !== "self" || reference.visibility !== "members"))
      ) {
        return new ForbiddenError("", "forbidden")
      }

      occupancy = sql`EXISTS (SELECT 1 FROM ${collectionValues} v WHERE v.organization_id=r.organization_id AND v.app_id=r.app_id AND v.collection_id=${props.query.occupancy.collectionId} AND v.field_id=${props.query.occupancy.field} AND v.claim=json_quote(r.record_id))`

      if (props.query.occupancy.occupied !== undefined) {
        conditions.push(sql`${occupancy}=${props.query.occupancy.occupied ? 1 : 0}`)
      }
    }

    const refs = new ReferenceQuery().execute({
      definition: props.definition,
      collection,
      query: props.query,
      employeeDate: this.options.employeeDate,
      manager: this.options.actor.canManage,
    })

    if (!refs) {
      return new ForbiddenError("", "forbidden")
    }

    conditions.push(...refs.filters)

    let order = refs.order ?? sql`r.record_id`

    if (props.query.standard?.orderByName) {
      if (props.query.sort || refs.order) {
        return new UnprocessableError("", "invalid")
      }

      order = sql`r.base_name ${props.query.standard.orderByName === "desc" ? sql`DESC` : sql`ASC`},r.record_id`
    }

    if (props.query.sort) {
      const spec = fields.get(props.query.sort.field)

      if (!spec || spec.many) {
        return new ForbiddenError("", "forbidden")
      }

      const column = spec.kind === "number" ? sql`v.numeric_value` : sql`json_extract(v.scalar,'$')`

      order = sql`(SELECT ${column} FROM ${collectionValues} v WHERE ${this.match(spec.id)}) ${props.query.sort.direction === "desc" ? sql`DESC` : sql`ASC`} NULLS LAST,r.record_id`
    }

    const source = this.options.extensionSource
      ? sql`(SELECT ${organizationId} AS organization_id,${props.query.appId} AS app_id,${collection.id} AS collection_id,b.record_id,
    b.revision as standard_revision,b.name AS base_name,b.status AS base_status,json_object('name',b.name,'status',b.status,'revision',b.revision) AS standard,
    coalesce(x.values_json,'{}') AS values_json,coalesce(x.revision,0) AS revision,coalesce(x.version,${props.version}) AS version,
    coalesce(x.state,'active') AS state,x.created_at,x.ended_at
    FROM (${this.options.extensionSource}) b LEFT JOIN ${collectionRecords} x ON x.organization_id=${organizationId} AND x.app_id=${props.query.appId} AND x.collection_id=${collection.id} AND x.record_id=b.record_id)`
      : collectionRecords

    const statement = sql`${refs.prefix}${this.options.extensionSource ? sql`SELECT r.standard_revision,r.standard,` : sql`SELECT NULL AS standard,`}${refs.select} AS expanded,r.created_at,r.ended_at,r.record_id,r.values_json,r.revision,r.state,r.version,${occupancy} AS occupied FROM ${source} r ${refs.joins} WHERE ${sql.join(conditions, sql` AND `)} ORDER BY ${order} LIMIT ${props.query.limit + 1} OFFSET ${props.query.offset}`

    return { query: statement, fields }
  }
}
