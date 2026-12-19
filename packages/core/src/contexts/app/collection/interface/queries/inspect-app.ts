import { definitionImpact } from "@/contexts/app/collection/domain/policies/definition-impact.policy"
import type { z } from "zod"
import type { AppActor } from "@/contexts/app/collection/domain/definitions/command.definition"
import { appDefinition } from "@/contexts/app/collection/domain/definitions/collection.definition"
import type { inspectApp } from "@/contexts/app/collection/domain/definitions/inspect.definition"

type Context = {
  database: D1Database
  actor: AppActor
  guards: readonly D1PreparedStatement[]
  auditInspection: () => readonly D1PreparedStatement[]
}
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

export async function inspectApplication(c: Context, query: z.infer<typeof inspectApp>) {
  const { database, actor, guards } = c
  const organization = actor.organizationId
  const audit = c.auditInspection()
  if (!audit.length) return "unavailable"
  if (query.view === "history") {
    if (!actor.canManage) return "forbidden"
    const history = database
      .prepare(`SELECT e.sequence,e.command_id,e.actor_json,e.reason,e.action,e.recorded_at,e.effective_at,coalesce(m.snapshot_json,e.snapshot_json) AS snapshot_json
 FROM collection_events e LEFT JOIN collection_migration_rows m ON m.organization_id=e.organization_id AND m.app_id=e.app_id AND m.sequence=e.sequence AND m.collection_id=?4 AND m.record_id=?5
 WHERE e.organization_id=?1 AND e.app_id=?2 AND e.sequence<?3
 AND (m.sequence IS NOT NULL OR (json_extract(e.snapshot_json,'$.row.collectionId')=?4 AND json_extract(e.snapshot_json,'$.row.recordId')=?5))
 ORDER BY e.sequence DESC LIMIT ?`)
      .bind(
        organization,
        query.appId,
        query.before ?? Number.MAX_SAFE_INTEGER,
        query.collectionId,
        query.recordId,
        query.limit + 1,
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
  if (query.view === "definition" && !designer) return "forbidden"
  const statement =
    query.view === "catalog"
      ? database
          .prepare(`SELECT p.app_id,p.version,v.definition_json FROM (
 SELECT organization_id,app_id,max(version) AS version FROM collection_publications
 WHERE organization_id=? AND app_id>? AND app_id NOT LIKE 'ext:%' GROUP BY organization_id,app_id ORDER BY app_id LIMIT ?
 ) p JOIN collection_versions v USING(organization_id,app_id,version) ORDER BY p.app_id`)
          .bind(organization, query.after ?? "", query.limit + 1)
      : database
          .prepare(`SELECT v.app_id,v.version,v.definition_json,(SELECT max(sequence) FROM collection_events WHERE organization_id=v.organization_id AND app_id=v.app_id) AS sequence,(SELECT coalesce(max(version),0) FROM collection_publications p WHERE p.organization_id=v.organization_id AND p.app_id=v.app_id) AS published,
 (SELECT current.definition_json FROM collection_publications p JOIN collection_versions current USING(organization_id,app_id,version)
 WHERE p.organization_id=v.organization_id AND p.app_id=v.app_id ORDER BY p.version DESC LIMIT 1) AS published_json
 FROM collection_versions v WHERE v.organization_id=? AND v.app_id=? AND (? IS NULL OR version=?) ORDER BY version DESC LIMIT 1`)
          .bind(organization, query.appId, query.version ?? null, query.version ?? null)
  const results = await database.batch<DefinitionRow>([...guards, statement, ...audit])
  const rows = results[guards.length]!.results
  if (query.view === "definition") {
    const row = rows[0]
    if (!row) return "unavailable"
    const definition = appDefinition.parse(JSON.parse(row.definition_json))
    const published = row.published_json
      ? appDefinition.parse(JSON.parse(row.published_json))
      : null
    if (row.published && !published) return "unavailable"
    return {
      version: row.version,
      published: row.published,
      sequence: row.sequence,
      definition,
      impact: definitionImpact(published, definition),
    }
  }
  const apps = rows.slice(0, query.limit).flatMap((row) => {
    const app = appDefinition.parse(JSON.parse(row.definition_json))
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
