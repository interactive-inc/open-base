import { UnavailableError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DefinitionImpactService } from "@open-base/core/app/collection/domain/services/definition-impact.service"
import type { z } from "zod"
import type { AppActor } from "@open-base/core/app/collection/domain/values/app-change.value"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"
import type { inspectApp } from "@open-base/core/app/collection/interface/queries/app-inspect"
import {
  collectionEvents,
  collectionMigrationRows,
  collectionPublications,
  collectionVersions,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

const definitionImpactService = new DefinitionImpactService()

type Props = Readonly<{
  query: z.infer<typeof inspectApp>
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
    const query = props.query

    const database = this.c.env.DB
    const actor = props.actor
    const guards = props.guards
    const organization = actor.organizationId
    const audit = props.auditInspection()

    if (!audit.length) {
      return new UnavailableError("app_audit_unavailable")
    }

    if (query.view === "history") {
      if (!actor.canManage) {
        return new ForbiddenError("", "forbidden")
      }

      const appId = query.appId
      const collectionId = query.collectionId
      const recordId = query.recordId

      const history = toD1Statement(
        database,
        sql`SELECT e.sequence,e.command_id,e.actor_json,e.reason,e.action,e.recorded_at,e.effective_at,coalesce(m.snapshot_json,e.snapshot_json) AS snapshot_json
 FROM ${collectionEvents} e LEFT JOIN ${collectionMigrationRows} m ON m.organization_id=e.organization_id AND m.app_id=e.app_id AND m.sequence=e.sequence AND m.collection_id=${collectionId} AND m.record_id=${recordId}
 WHERE e.organization_id=${organization} AND e.app_id=${appId} AND e.sequence<${query.before ?? Number.MAX_SAFE_INTEGER}
 AND (m.sequence IS NOT NULL OR (json_extract(e.snapshot_json,'$.row.collectionId')=${collectionId} AND json_extract(e.snapshot_json,'$.row.recordId')=${recordId}))
 ORDER BY e.sequence DESC LIMIT ${query.limit + 1}`,
      )

      const batch = await database.batch<HistoryRow>([...guards, history, ...audit])
      const rows = batch[guards.length]!.results

      return {
        history: rows.slice(0, query.limit).map((row) => ({
          sequence: row.sequence,
          commandId: row.command_id,
          actor: JSON.parse(row.actor_json),
          reason: row.reason,
          action: row.action,
          recordedAt: row.recorded_at,
          effectiveAt: row.effective_at,
          snapshot: JSON.parse(row.snapshot_json),
        })),
        before: rows.length > query.limit ? rows[query.limit - 1]!.sequence : null,
      }
    }

    const designer = actor.canDesign || actor.canPublish

    if (query.view === "definition" && !designer) {
      return new ForbiddenError("", "forbidden")
    }

    const statement =
      query.view === "catalog"
        ? toD1Statement(
            database,
            sql`SELECT p.app_id,p.version,v.definition_json FROM (
 SELECT organization_id,app_id,max(version) AS version FROM ${collectionPublications}
 WHERE organization_id=${organization} AND app_id>${query.after ?? ""} AND app_id NOT LIKE 'ext:%' GROUP BY organization_id,app_id ORDER BY app_id LIMIT ${query.limit + 1}
 ) p JOIN ${collectionVersions} v USING(organization_id,app_id,version) ORDER BY p.app_id`,
          )
        : toD1Statement(
            database,
            sql`SELECT v.app_id,v.version,v.definition_json,(SELECT max(sequence) FROM ${collectionEvents} WHERE organization_id=v.organization_id AND app_id=v.app_id) AS sequence,(SELECT coalesce(max(version),0) FROM ${collectionPublications} p WHERE p.organization_id=v.organization_id AND p.app_id=v.app_id) AS published,
 (SELECT current.definition_json FROM ${collectionPublications} p JOIN ${collectionVersions} current USING(organization_id,app_id,version)
 WHERE p.organization_id=v.organization_id AND p.app_id=v.app_id ORDER BY p.version DESC LIMIT 1) AS published_json
 FROM ${collectionVersions} v WHERE v.organization_id=${organization} AND v.app_id=${query.appId} ${query.version === undefined ? sql`` : sql`AND version=${query.version}`} ORDER BY version DESC LIMIT 1`,
          )

    const results = await database.batch<DefinitionRow>([...guards, statement, ...audit])
    const rows = results[guards.length]!.results

    if (query.view === "definition") {
      const row = rows[0]

      if (!row) {
        return new NotFoundError("app_not_found")
      }

      const definition = collectionRules.appDefinition.parse(JSON.parse(row.definition_json))

      const published = row.published_json
        ? collectionRules.appDefinition.parse(JSON.parse(row.published_json))
        : null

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

    const apps = rows.slice(0, query.limit).flatMap((row) => {
      const app = collectionRules.appDefinition.parse(JSON.parse(row.definition_json))

      const collections = app.collections
        .filter(
          (collection) => actor.canManage || (actor.employeeId && collection.access !== "managers"),
        )
        .map((collection) => ({
          ...collection,
          fields: collection.fields.filter((f) => actor.canManage || f.visibility !== "managers"),
        }))

      return collections.length ? [{ ...app, version: row.version, collections }] : []
    })

    return { apps, after: rows.length > query.limit ? rows[query.limit - 1]!.app_id : null }
  }
}
