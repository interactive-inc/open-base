import { employeeReferences } from "@open-base/core/app/collection/domain/policies/employee-references.policy"
import { prepareMigration } from "@open-base/core/app/collection/infrastructure/repositories/prepare-migration"
import { compatibleDefinition } from "@open-base/core/app/collection/domain/policies/compatible-definition.policy"
import {
  AppChangeEntity,
  type AppRow,
  type AppSnapshot,
} from "@open-base/core/app/collection/domain/entities/app-change.entity"
import type {
  AppActor,
  AppCommand,
} from "@open-base/core/app/collection/domain/definitions/command.definition"
import {
  appDefinition,
  recordValues,
} from "@open-base/core/app/collection/domain/definitions/collection.definition"
import { projectRecord } from "@open-base/core/app/collection/infrastructure/repositories/project-record"
import {
  collectionEvents,
  collectionFields,
  collectionPublications,
  collectionRecords,
  collectionVersions,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Context = Readonly<{
  database: D1Database
  actor: AppActor
  guards: readonly D1PreparedStatement[]
  canReferenceEmployees: (ids: readonly string[]) => Promise<boolean>
  auditRead: (
    targetId: string,
    view: string,
    metadata: Record<string, unknown>,
  ) => readonly D1PreparedStatement[]
  audit: (change: AppChangeEntity) => readonly D1PreparedStatement[]
}>
export class AppRepository {
  constructor(private readonly c: Context) {}
  async receipt(command: AppCommand, fingerprint: string) {
    const db = this.c.database
    const receipt = toD1Statement(
      db,
      sql`SELECT fingerprint,sequence FROM ${collectionEvents} WHERE organization_id=${this.c.actor.organizationId} AND app_id=${command.appId} AND command_id=${command.commandId}`,
    )
    const result = await db.batch<{ fingerprint: string; sequence: number }>([
      ...this.c.guards,
      receipt,
    ])
    const row = result.at(-1)?.results[0]
    if (!row) return null
    if (row.fingerprint !== fingerprint) return "conflict" as const
    const audit = this.c.auditRead(command.appId, "replay", {
      operation: command.action,
      command_id: command.commandId,
      sequence: row.sequence,
    })
    if (!audit.length) throw new Error("Missing replay audit")
    await db.batch([...this.c.guards, ...audit])
    return { sequence: row.sequence, replayed: true }
  }
  async load(command: AppCommand): Promise<AppSnapshot> {
    const db = this.c.database
    const predicate = sql`WHERE organization_id=${this.c.actor.organizationId} AND app_id=${command.appId}`
    const head = await toD1Statement(
      db,
      sql`SELECT
 (SELECT coalesce(max(sequence),0) FROM ${collectionEvents} ${predicate}) AS sequence,
 (SELECT coalesce(max(version),0) FROM ${collectionVersions} ${predicate}) AS latest,
 (SELECT coalesce(max(version),0) FROM ${collectionPublications} ${predicate}) AS published`,
    ).first<{ sequence: number; latest: number; published: number }>()
    if (!head) throw new Error("Missing app snapshot")
    const version = command.action === "publish" ? command.version : head.published
    const definition = version
      ? await toD1Statement(
          db,
          sql`SELECT definition_json FROM ${collectionVersions} ${predicate} AND version=${version}`,
        ).first<string>("definition_json")
      : null
    const record =
      "recordId" in command
        ? await toD1Statement(
            db,
            sql`SELECT revision,state,values_json,owner_id FROM ${collectionRecords} ${predicate} AND collection_id=${command.collectionId} AND record_id=${command.recordId}`,
          ).first<{
            revision: number
            state: AppRow["state"]
            values_json: string
            owner_id: string | null
          }>()
        : null
    return {
      ...head,
      definition: definition ? appDefinition.parse(JSON.parse(definition)) : null,
      row:
        record && "recordId" in command
          ? {
              collectionId: command.collectionId,
              recordId: command.recordId,
              revision: record.revision,
              state: record.state,
              owner: record.owner_id,
              values: recordValues.parse(JSON.parse(record.values_json)),
            }
          : null,
    }
  }
  async save(change: AppChangeEntity, fingerprint: string) {
    if (!(change instanceof AppChangeEntity) || change.actor !== this.c.actor)
      return "forbidden" as const
    const { command, actor, definition, row, sequence, now } = change
    const db = this.c.database
    const scope = [actor.organizationId, command.appId]
    const app = sql`${actor.organizationId},${command.appId}`
    const version = command.action === "draft" ? command.expectedVersion + 1 : command.version
    const statements = [
      ...this.c.guards,
      toD1Statement(
        db,
        sql`INSERT INTO ${collectionEvents}
 (organization_id,app_id,sequence,command_id,fingerprint,actor_account_id,actor_json,reason,action,recorded_at,effective_at,snapshot_json)
 VALUES(${app},${sequence},${command.commandId},${fingerprint},${actor.accountId},${JSON.stringify(actor)},${command.reason},${command.action},${now},${command.effectiveAt ?? now},${JSON.stringify({ version, row })})`,
      ),
    ]
    if (command.action === "draft") {
      const fields = definition.collections.flatMap((c) =>
        c.fields.map((f) => [c.id, f.id, f.kind, f.many ? 32 : 1, f.target ?? null]),
      )
      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionVersions} VALUES(${app},${version},${sequence},${JSON.stringify(definition)})`,
        ),
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionFields} SELECT ${app},value->>0,${version},value->>1,value->>2,value->>3,value->>4 FROM json_each(${JSON.stringify(fields)})`,
        ),
      )
    } else if (command.action === "publish") {
      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionPublications} VALUES(${app},${version},${sequence})`,
        ),
      )
      if (command.expectedPublishedVersion) {
        const raw = await toD1Statement(
          db,
          sql`SELECT definition_json FROM ${collectionVersions} WHERE organization_id=${actor.organizationId} AND app_id=${command.appId} AND version=${command.expectedPublishedVersion}`,
        ).first<string>("definition_json")
        if (!raw) return "conflict" as const
        const previous = appDefinition.parse(JSON.parse(raw))
        if (command.migration) {
          const migration = await prepareMigration({
            db,
            scope,
            previous,
            definition,
            version,
            sequence,
            plan: command.migration,
            canReferenceEmployees: this.c.canReferenceEmployees,
          })
          if (!migration) return "invalid" as const
          statements.push(...migration)
        } else if (!compatibleDefinition(previous, definition)) return "migration_required" as const
      }
    } else {
      const collection = definition.collections.find((c) => c.id === command.collectionId)
      if (!row || !collection) return "invalid" as const
      if (row.state === "active") {
        const ids = employeeReferences(collection, row)
        if (ids.length && !(await this.c.canReferenceEmployees(ids))) return "forbidden" as const
      }
      statements.push(...projectRecord(db, scope, version, sequence, collection, row, now))
    }
    const audit = this.c.audit(change)
    if (!audit.length) throw new Error("Missing app audit")
    statements.push(...audit)
    try {
      await db.batch(statements)
      return { sequence, replayed: false }
    } catch (error) {
      const replay = await this.receipt(command, fingerprint)
      if (replay) return replay
      if (
        error instanceof Error &&
        /UNIQUE constraint failed: collection_|FOREIGN KEY constraint failed|app_reference_invalid|app_sequence_conflict|app_record_conflict/.test(
          error.message,
        )
      )
        return "conflict" as const
      throw error
    }
  }
}
