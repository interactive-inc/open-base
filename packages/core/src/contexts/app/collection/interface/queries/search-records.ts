import type { z } from "zod"
import { referenceQuery } from "@open-base/core/app/collection/interface/queries/reference-query"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import {
  appDefinition,
  recordValues,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"
import { appSearch } from "@open-base/core/app/collection/domain/definitions/search.definition"
import type { AppActor } from "@open-base/core/app/collection/domain/definitions/command.definition"
import {
  collectionEvents,
  collectionPublications,
  collectionRecords,
  collectionValues,
  collectionVersions,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql, type SQL } from "drizzle-orm"

type Context = {
  extensionSource?: string | undefined
  observeSearch?: (measurement: {
    rowsRead: number
    rowsWritten: number
    durationMs: number
  }) => void
  auditSearch: (disclosure: {
    version: number
    fields: string[]
    records: { recordId: string; revision: number; standardRevision?: number }[]
  }) => readonly D1PreparedStatement[]
  employeeDate?: CalendarDate | null
  database: D1Database
  actor: AppActor
  guards: readonly D1PreparedStatement[]
}
type Row = {
  created_at: number
  ended_at: number | null
  standard: string | null
  standard_revision: number | null
  expanded: string
  occupied: number | null
  record_id: string
  values_json: string
  revision: number
  state: string
  version: number
}
const match = (field: string) =>
  sql`v.organization_id=r.organization_id AND v.app_id=r.app_id AND v.collection_id=r.collection_id AND v.record_id=r.record_id AND v.field_id=${field}`
export async function searchRecords(
  { database, actor, guards, employeeDate, extensionSource, auditSearch, observeSearch }: Context,
  input: unknown,
) {
  const parsed = appSearch.safeParse(input)
  if (!parsed.success) return "invalid"
  const query = parsed.data
  const { organizationId } = actor
  const { appId } = query
  const publication = await toD1Statement(
    database,
    sql`SELECT p.version,d.definition_json,(SELECT max(sequence) FROM ${collectionEvents} e WHERE e.organization_id=p.organization_id AND e.app_id=p.app_id) AS sequence FROM ${collectionPublications} p JOIN ${collectionVersions} d USING(organization_id,app_id,version)
 WHERE p.organization_id=${organizationId} AND p.app_id=${appId} ORDER BY p.version DESC LIMIT 1`,
  ).first<{ version: number; definition_json: string; sequence: number }>()
  if (!publication) return "unavailable"
  const definition = appDefinition.parse(JSON.parse(publication.definition_json))
  const prepared = compileRecordSearch(
    { actor, employeeDate, extensionSource },
    query,
    definition,
    publication.version,
  )
  if (typeof prepared === "string") return prepared
  const { query: search, fields } = prepared
  const statement = toD1Statement(database, search)
  const batch = await database.batch<Row>([...guards, statement])
  const { results: rows, meta } = batch[guards.length]!
  observeSearch?.({
    rowsRead: meta.rows_read,
    rowsWritten: meta.rows_written,
    durationMs: meta.duration,
  })
  const result = {
    version: publication.version,
    fields: [...fields.values()],
    nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
    records: rows.slice(0, query.limit).map((row) => ({
      recordId: row.record_id,
      ...(row.standard ? { standard: JSON.parse(row.standard) } : {}),
      ...(query.references ? { references: JSON.parse(row.expanded) } : {}),
      ...(query.occupancy ? { occupied: row.occupied === 1 } : {}),
      revision: row.revision,
      state: row.state,
      createdAt: row.created_at,
      endedAt: row.ended_at,
      version: row.version,
      values: Object.fromEntries(
        Object.entries(recordValues.parse(JSON.parse(row.values_json))).filter(([key]) =>
          fields.has(key),
        ),
      ),
    })),
  }

  const audit = auditSearch({
    version: publication.version,
    fields: [...fields.keys()],
    records: result.records.map(({ recordId, revision }, index) => ({
      recordId,
      revision,
      ...(extensionSource ? { standardRevision: rows[index]!.standard_revision! } : {}),
    })),
  })
  if (!audit.length) return "unavailable"
  const sameSnapshot = toD1Statement(
    database,
    sql`SELECT CASE WHEN ${publication.sequence}=(SELECT max(sequence) FROM ${collectionEvents} WHERE organization_id=${organizationId} AND app_id=${appId}) THEN 1 ELSE json_extract('{}','app_snapshot_changed') END`,
  )
  await database.batch([...guards, sameSnapshot, ...audit])
  return result
}

export function compileRecordSearch(
  {
    actor,
    employeeDate,
    extensionSource,
  }: Pick<Context, "actor" | "employeeDate" | "extensionSource">,
  query: z.infer<typeof appSearch>,
  definition: z.infer<typeof appDefinition>,
  version: number,
) {
  const { organizationId } = actor
  const { appId } = query
  const collection = definition.collections.find((c) => c.id === query.collectionId)
  if (
    !collection ||
    (!actor.canManage &&
      ((!actor.employeeId &&
        !(actor.grant?.mode === "autonomous" && collection.access === "members")) ||
        collection.access === "managers" ||
        query.state === "void"))
  )
    return "forbidden"
  const fields = new Map(
    collection.fields
      .filter((f) => actor.canManage || f.visibility !== "managers")
      .map((f) => [f.id, f]),
  )
  if (
    query.appId.startsWith("ext:") !== Boolean(extensionSource) ||
    (query.standard && !extensionSource)
  )
    return "forbidden"
  const conditions: SQL[] = [
    sql`r.organization_id=${organizationId}`,
    sql`r.app_id=${appId}`,
    sql`r.collection_id=${collection.id}`,
    sql`r.state=${query.state}`,
    sql`${version}=(SELECT max(version) FROM ${collectionPublications} WHERE organization_id=${organizationId} AND app_id=${appId})`,
  ]
  if (!actor.canManage && collection.access === "self" && actor.employeeId)
    conditions.push(sql`r.owner_id=${actor.employeeId}`)
  if (query.standard?.name)
    conditions.push(sql`instr(lower(r.base_name),lower(${query.standard.name}))>0`)
  if (query.standard?.status) conditions.push(sql`r.base_status=${query.standard.status}`)
  if (query.recordId) conditions.push(sql`r.record_id=${query.recordId}`)
  for (const { field, operator, value } of query.filters) {
    const spec = fields.get(field)
    if (!spec) return "forbidden"
    const candidates = sql`SELECT v.record_id FROM ${collectionValues} v WHERE v.organization_id=${organizationId} AND v.app_id=${appId} AND v.collection_id=${collection.id} AND v.field_id=${field}`
    if (operator === "cleared") {
      if (value !== undefined) return "invalid"
      conditions.push(sql`r.record_id IN (${candidates} AND v.scalar='null')`)
      continue
    }
    if (operator === "missing") {
      if (value !== undefined) return "invalid"
      conditions.push(sql`r.record_id NOT IN (${candidates})`)
      continue
    }
    if (
      spec.many ||
      typeof value !==
        (spec.kind === "number" ? "number" : spec.kind === "boolean" ? "boolean" : "string") ||
      value === undefined
    )
      return "invalid"
    let comparison: SQL
    if (operator === "contains") {
      if (spec.kind !== "text" || typeof value !== "string" || !value.length) return "invalid"
      comparison = sql`instr(json_extract(v.scalar,'$'),${value})>0`
    } else if (operator === "gte" || operator === "lte") {
      if (spec.kind !== "number" && spec.kind !== "date") return "invalid"
      const bound = typeof value === "number" ? value : JSON.stringify(value)
      const column = spec.kind === "number" ? sql`v.numeric_value` : sql`v.scalar`
      comparison = operator === "gte" ? sql`${column}>=${bound}` : sql`${column}<=${bound}`
    } else comparison = sql`v.scalar=${JSON.stringify(value)}`
    conditions.push(sql`r.record_id IN (${candidates} AND ${comparison})`)
  }
  let occupancy = sql`NULL`
  if (query.occupancy) {
    const { collectionId, field, occupied } = query.occupancy
    const source = definition.collections.find((c) => c.id === collectionId)
    const reference = source?.fields.find((f) => f.id === field)
    if (
      !reference ||
      reference.target !== collection.id ||
      reference.unique !== "active" ||
      (!actor.canManage && (source?.access !== "self" || reference.visibility !== "members"))
    )
      return "forbidden"
    occupancy = sql`EXISTS (SELECT 1 FROM ${collectionValues} v WHERE v.organization_id=r.organization_id AND v.app_id=r.app_id AND v.collection_id=${collectionId} AND v.field_id=${field} AND v.claim=json_quote(r.record_id))`
    if (occupied !== undefined) conditions.push(sql`${occupancy}=${occupied ? 1 : 0}`)
  }
  const refs = referenceQuery({
    definition,
    collection,
    query,
    employeeDate,
    manager: actor.canManage,
  })
  if (!refs) return "forbidden"
  conditions.push(...refs.filters)
  let order = refs.order ?? sql`r.record_id`
  if (query.standard?.orderByName) {
    if (query.sort || refs.order) return "invalid"
    order = sql`r.base_name ${query.standard.orderByName === "desc" ? sql`DESC` : sql`ASC`},r.record_id`
  }
  if (query.sort) {
    const spec = fields.get(query.sort.field)
    if (!spec || spec.many) return "forbidden"
    const column = spec.kind === "number" ? sql`v.numeric_value` : sql`json_extract(v.scalar,'$')`
    order = sql`(SELECT ${column} FROM ${collectionValues} v WHERE ${match(spec.id)}) ${query.sort.direction === "desc" ? sql`DESC` : sql`ASC`} NULLS LAST,r.record_id`
  }
  const source = extensionSource
    ? sql`(SELECT ${organizationId} AS organization_id,${appId} AS app_id,${collection.id} AS collection_id,b.record_id,
    b.revision as standard_revision,b.name AS base_name,b.status AS base_status,json_object('name',b.name,'status',b.status,'revision',b.revision) AS standard,
    coalesce(x.values_json,'{}') AS values_json,coalesce(x.revision,0) AS revision,coalesce(x.version,${version}) AS version,
    coalesce(x.state,'active') AS state,x.created_at,x.ended_at
    FROM (${
      // 拡張の列は所有者が公開する固定の問い合わせで、外から来た値を含まない。
      sql.raw(extensionSource)
    }) b LEFT JOIN ${collectionRecords} x ON x.organization_id=${organizationId} AND x.app_id=${appId} AND x.collection_id=${collection.id} AND x.record_id=b.record_id)`
    : collectionRecords
  const statement = sql`${refs.prefix}${extensionSource ? sql`SELECT r.standard_revision,r.standard,` : sql`SELECT NULL AS standard,`}${refs.select} AS expanded,r.created_at,r.ended_at,r.record_id,r.values_json,r.revision,r.state,r.version,${occupancy} AS occupied FROM ${source} r ${refs.joins} WHERE ${sql.join(conditions, sql` AND `)} ORDER BY ${order} LIMIT ${query.limit + 1} OFFSET ${query.offset}`
  return { query: statement, fields }
}
