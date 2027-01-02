import { splitPage } from "@open-base/core/lib/utils"
import { UnavailableError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DefinitionImpactService } from "@open-base/core/collection/collection/domain/services/definition-impact.service"
import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"
import { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import {
  collectionEvents,
  collectionMigrationRows,
  collectionPublications,
  collectionVersions,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

const definitionImpactService = new DefinitionImpactService()

type Props = Readonly<{
  query:
    | Readonly<{ view: "catalog"; after?: string | undefined; limit: number }>
    | Readonly<{ view: "definition"; appId: string; version?: number | undefined }>
    | Readonly<{
        view: "history"
        appId: string
        collectionId: string
        recordId: string
        before?: number | undefined
        limit: number
      }>
  actor: AppActor
  guards: readonly D1PreparedStatement[]
  auditInspection: () => readonly D1PreparedStatement[]
}>
type DefinitionRow = {
  sequence: number
  app_id: string
  version: number
  published: number
  published_json: string | null
  definition_json: string
}
type HistoryRow = {
  sequence: number
  command_id: string
  actor_json: string
  reason: string
  action: string
  recorded_at: number
  effective_at: number
  snapshot_json: string
}

export class InspectApplication {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const database = this.c.env.DB
    const audit = props.auditInspection()

    if (!audit.length) {
      return new UnavailableError("app_audit_unavailable")
    }

    if (props.query.view === "history") {
      if (!props.actor.canManage) {
        return new ForbiddenError("", "forbidden")
      }

      const history = toD1Statement(
        database,
        sql`SELECT e.sequence,e.command_id,e.actor_json,e.reason,e.action,e.recorded_at,e.effective_at,coalesce(m.snapshot_json,e.snapshot_json) AS snapshot_json
 FROM ${collectionEvents} e LEFT JOIN ${collectionMigrationRows} m ON m.organization_id=e.organization_id AND m.app_id=e.app_id AND m.sequence=e.sequence AND m.collection_id=${props.query.collectionId} AND m.record_id=${props.query.recordId}
 WHERE e.organization_id=${props.actor.organizationId} AND e.app_id=${props.query.appId} AND e.sequence<${props.query.before ?? Number.MAX_SAFE_INTEGER}
 AND (m.sequence IS NOT NULL OR (json_extract(e.snapshot_json,'$.row.collectionId')=${props.query.collectionId} AND json_extract(e.snapshot_json,'$.row.recordId')=${props.query.recordId}))
 ORDER BY e.sequence DESC LIMIT ${props.query.limit + 1}`,
      )

      const batch = await database.batch<HistoryRow>([...props.guards, history, ...audit])
      const page = splitPage(batch[props.guards.length]!.results, props.query.limit)

      return {
        history: page.items.map((row) => ({
          sequence: row.sequence,
          commandId: row.command_id,
          actor: JSON.parse(row.actor_json),
          reason: row.reason,
          action: row.action,
          recordedAt: row.recorded_at,
          effectiveAt: row.effective_at,
          snapshot: JSON.parse(row.snapshot_json),
        })),
        before: page.nextAfter?.sequence ?? null,
      }
    }

    const designer = props.actor.canDesign || props.actor.canPublish

    if (props.query.view === "definition" && !designer) {
      return new ForbiddenError("", "forbidden")
    }

    const statement =
      props.query.view === "catalog"
        ? toD1Statement(
            database,
            sql`SELECT p.app_id,p.version,v.definition_json FROM (
 SELECT organization_id,app_id,max(version) AS version FROM ${collectionPublications}
 WHERE organization_id=${props.actor.organizationId} AND app_id>${props.query.after ?? ""} AND app_id NOT LIKE 'ext:%' GROUP BY organization_id,app_id ORDER BY app_id LIMIT ${props.query.limit + 1}
 ) p JOIN ${collectionVersions} v USING(organization_id,app_id,version) ORDER BY p.app_id`,
          )
        : toD1Statement(
            database,
            sql`SELECT v.app_id,v.version,v.definition_json,(SELECT max(sequence) FROM ${collectionEvents} WHERE organization_id=v.organization_id AND app_id=v.app_id) AS sequence,(SELECT coalesce(max(version),0) FROM ${collectionPublications} p WHERE p.organization_id=v.organization_id AND p.app_id=v.app_id) AS published,
 (SELECT current.definition_json FROM ${collectionPublications} p JOIN ${collectionVersions} current USING(organization_id,app_id,version)
 WHERE p.organization_id=v.organization_id AND p.app_id=v.app_id ORDER BY p.version DESC LIMIT 1) AS published_json
 FROM ${collectionVersions} v WHERE v.organization_id=${props.actor.organizationId} AND v.app_id=${props.query.appId} ${props.query.version === undefined ? sql`` : sql`AND version=${props.query.version}`} ORDER BY version DESC LIMIT 1`,
          )

    const results = await database.batch<DefinitionRow>([...props.guards, statement, ...audit])
    const rows = results[props.guards.length]!.results

    if (props.query.view === "definition") {
      const row = rows[0]

      if (!row) {
        return new NotFoundError("app_not_found")
      }

      const definition = AppDefinitionValue.restore(row.definition_json)

      const published = row.published_json ? AppDefinitionValue.restore(row.published_json) : null

      if (row.published && !published) {
        return new NotFoundError("app_not_found")
      }

      return {
        version: row.version,
        published: row.published,
        sequence: row.sequence,
        definition,
        impact: definitionImpactService.assess(published, definition),
      }
    }

    const page = splitPage(rows, props.query.limit)

    const apps = page.items.flatMap((row) => {
      const app = AppDefinitionValue.restore(row.definition_json)

      const collections = app.collections
        .filter(
          (collection) =>
            props.actor.canManage || (props.actor.employeeId && collection.access !== "managers"),
        )
        .map((collection) => ({
          id: collection.id,
          label: collection.label,
          fields: collection.fields.filter(
            (f) => props.actor.canManage || f.visibility !== "managers",
          ),
          access: collection.access,
          ownerField: collection.ownerField,
        }))

      return collections.length
        ? [{ id: app.id, label: app.label, collections, version: row.version }]
        : []
    })

    return {
      apps,
      after: page.nextAfter?.app_id ?? null,
    }
  }
}
