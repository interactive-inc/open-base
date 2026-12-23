import { ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import type { z } from "zod"
import { ReferenceQuery } from "@open-base/core/app/collection/interface/queries/reference-query"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"
import type { appSearch } from "@open-base/core/app/collection/interface/queries/app-search"
import type { AppActor } from "@open-base/core/app/collection/domain/values/app-change.value"
import {
  collectionPublications,
  collectionRecords,
  collectionValues,
} from "@open-base/core/database/schema/app/collection"
import { sql, type SQL } from "drizzle-orm"

type SearchOptions = Readonly<{
  actor: AppActor
  employeeDate?: CalendarDate | null
  extensionSource?: string | undefined
}>

type Props = Readonly<{
  query: z.infer<typeof appSearch>
  definition: z.infer<typeof collectionRules.appDefinition>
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
    const collection = props.definition.collections.find((c) => c.id === props.query.collectionId)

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
      const collectionId = props.query.occupancy.collectionId
      const field = props.query.occupancy.field
      const source = props.definition.collections.find((c) => c.id === collectionId)
      const reference = source?.fields.find((f) => f.id === field)

      if (
        !reference ||
        reference.target !== collection.id ||
        reference.unique !== "active" ||
        (!this.options.actor.canManage &&
          (source?.access !== "self" || reference.visibility !== "members"))
      ) {
        return new ForbiddenError("", "forbidden")
      }

      occupancy = sql`EXISTS (SELECT 1 FROM ${collectionValues} v WHERE v.organization_id=r.organization_id AND v.app_id=r.app_id AND v.collection_id=${collectionId} AND v.field_id=${field} AND v.claim=json_quote(r.record_id))`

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
    FROM (${
      // 拡張の列は所有者が公開する固定の問い合わせで、外から来た値を含まない。
      sql.raw(this.options.extensionSource)
    }) b LEFT JOIN ${collectionRecords} x ON x.organization_id=${organizationId} AND x.app_id=${props.query.appId} AND x.collection_id=${collection.id} AND x.record_id=b.record_id)`
      : collectionRecords

    const statement = sql`${refs.prefix}${this.options.extensionSource ? sql`SELECT r.standard_revision,r.standard,` : sql`SELECT NULL AS standard,`}${refs.select} AS expanded,r.created_at,r.ended_at,r.record_id,r.values_json,r.revision,r.state,r.version,${occupancy} AS occupied FROM ${source} r ${refs.joins} WHERE ${sql.join(conditions, sql` AND `)} ORDER BY ${order} LIMIT ${props.query.limit + 1} OFFSET ${props.query.offset}`

    return { query: statement, fields }
  }
}
