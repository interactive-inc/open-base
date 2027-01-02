import { splitPage } from "@open-base/core/lib/utils"
import { UnavailableError, ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompileRecordSearch } from "@open-base/core/collection/collection/interface/queries/compile-record-search"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"
import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"
import {
  collectionEvents,
  collectionPublications,
  collectionVersions,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql, type SQL } from "drizzle-orm"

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
  extensionSource?: SQL | undefined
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
  actor: AppActor
  guards: readonly D1PreparedStatement[]
}>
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

export class SearchRecords {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const publication = await toD1Statement(
      this.c.env.DB,
      sql`SELECT p.version,d.definition_json,(SELECT max(sequence) FROM ${collectionEvents} e WHERE e.organization_id=p.organization_id AND e.app_id=p.app_id) AS sequence FROM ${collectionPublications} p JOIN ${collectionVersions} d USING(organization_id,app_id,version)
 WHERE p.organization_id=${props.actor.organizationId} AND p.app_id=${props.query.appId} ORDER BY p.version DESC LIMIT 1`,
    ).first<{ version: number; definition_json: string; sequence: number }>()

    if (!publication) {
      return new NotFoundError("app_not_found")
    }

    const definition = AppDefinitionValue.restore(publication.definition_json)

    const prepared = new CompileRecordSearch({
      actor: props.actor,
      employeeDate: props.employeeDate,
      extensionSource: props.extensionSource,
    }).execute({ query: props.query, definition, version: publication.version })

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    const search = prepared.query
    const statement = toD1Statement(this.c.env.DB, search)
    const batch = await this.c.env.DB.batch<Row>([...props.guards, statement])
    const source = batch[props.guards.length]!
    const page = splitPage(source.results, props.query.limit)

    props.observeSearch?.({
      rowsRead: source.meta.rows_read,
      rowsWritten: source.meta.rows_written,
      durationMs: source.meta.duration,
    })

    const result = {
      version: publication.version,
      fields: [...prepared.fields.values()],
      nextOffset: page.nextAfter !== null ? props.query.offset + props.query.limit : null,
      records: page.items.map((row) => ({
        recordId: row.record_id,
        ...(row.standard ? { standard: JSON.parse(row.standard) } : {}),
        ...(props.query.references ? { references: JSON.parse(row.expanded) } : {}),
        ...(props.query.occupancy ? { occupied: row.occupied === 1 } : {}),
        revision: row.revision,
        state: row.state,
        createdAt: row.created_at,
        endedAt: row.ended_at,
        version: row.version,
        values: Object.fromEntries(
          Object.entries(RecordValuesValue.restore(row.values_json).fields).filter((entry) =>
            prepared.fields.has(entry[0]),
          ),
        ),
      })),
    }

    const audit = props.auditSearch({
      version: publication.version,
      fields: [...prepared.fields.keys()],
      records: result.records.map((item, index) => ({
        recordId: item.recordId,
        revision: item.revision,
        ...(props.extensionSource
          ? { standardRevision: page.items[index]!.standard_revision! }
          : {}),
      })),
    })

    if (!audit.length) {
      return new UnavailableError("app_audit_unavailable")
    }

    const sameSnapshot = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN ${publication.sequence}=(SELECT max(sequence) FROM ${collectionEvents} WHERE organization_id=${props.actor.organizationId} AND app_id=${props.query.appId}) THEN 1 ELSE json_extract('{}','app_snapshot_changed') END`,
    )

    await this.c.env.DB.batch([...props.guards, sameSnapshot, ...audit])

    return result
  }
}
