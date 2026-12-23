import {
  UnavailableError,
  ApplicationError,
  NotFoundError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompileRecordSearch } from "@open-base/core/app/collection/interface/queries/compile-record-search"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"
import { appSearch } from "@open-base/core/app/collection/interface/queries/app-search"
import type { AppActor } from "@open-base/core/app/collection/domain/values/app-change.value"
import {
  collectionEvents,
  collectionPublications,
  collectionVersions,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  query: unknown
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
    const parsed = appSearch.safeParse(props.query)

    if (!parsed.success) {
      return new UnprocessableError("", "invalid")
    }

    const query = parsed.data
    const organizationId = props.actor.organizationId
    const appId = query.appId

    const publication = await toD1Statement(
      this.c.env.DB,
      sql`SELECT p.version,d.definition_json,(SELECT max(sequence) FROM ${collectionEvents} e WHERE e.organization_id=p.organization_id AND e.app_id=p.app_id) AS sequence FROM ${collectionPublications} p JOIN ${collectionVersions} d USING(organization_id,app_id,version)
 WHERE p.organization_id=${organizationId} AND p.app_id=${appId} ORDER BY p.version DESC LIMIT 1`,
    ).first<{ version: number; definition_json: string; sequence: number }>()

    if (!publication) {
      return new NotFoundError("app_not_found")
    }

    const definition = collectionRules.appDefinition.parse(JSON.parse(publication.definition_json))

    const prepared = new CompileRecordSearch({
      actor: props.actor,
      employeeDate: props.employeeDate,
      extensionSource: props.extensionSource,
    }).execute({ query, definition, version: publication.version })

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    const search = prepared.query
    const fields = prepared.fields
    const statement = toD1Statement(this.c.env.DB, search)
    const batch = await this.c.env.DB.batch<Row>([...props.guards, statement])
    const source = batch[props.guards.length]!
    const rows = source.results
    const meta = source.meta

    props.observeSearch?.({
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
          Object.entries(collectionRules.recordValues.parse(JSON.parse(row.values_json))).filter(
            (entry) => fields.has(entry[0]),
          ),
        ),
      })),
    }

    const audit = props.auditSearch({
      version: publication.version,
      fields: [...fields.keys()],
      records: result.records.map((item, index) => ({
        recordId: item.recordId,
        revision: item.revision,
        ...(props.extensionSource ? { standardRevision: rows[index]!.standard_revision! } : {}),
      })),
    })

    if (!audit.length) {
      return new UnavailableError("app_audit_unavailable")
    }

    const sameSnapshot = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN ${publication.sequence}=(SELECT max(sequence) FROM ${collectionEvents} WHERE organization_id=${organizationId} AND app_id=${appId}) THEN 1 ELSE json_extract('{}','app_snapshot_changed') END`,
    )

    await this.c.env.DB.batch([...props.guards, sameSnapshot, ...audit])

    return result
  }
}
