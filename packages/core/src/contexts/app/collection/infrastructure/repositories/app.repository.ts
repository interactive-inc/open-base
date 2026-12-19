import { employeeReferences } from "@/contexts/app/collection/domain/policies/employee-references.policy"
import { prepareMigration } from "@/contexts/app/collection/infrastructure/repositories/prepare-migration"
import { compatibleDefinition } from "@/contexts/app/collection/domain/policies/compatible-definition.policy"
import {
  AppChangeEntity,
  type AppRow,
  type AppSnapshot,
} from "@/contexts/app/collection/domain/entities/app-change.entity"
import type {
  AppActor,
  AppCommand,
} from "@/contexts/app/collection/domain/definitions/command.definition"
import {
  appDefinition,
  recordValues,
} from "@/contexts/app/collection/domain/definitions/collection.definition"
import { projectRecord } from "@/contexts/app/collection/infrastructure/repositories/project-record"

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
    const receipt = db
      .prepare(
        "SELECT fingerprint,sequence FROM collection_events WHERE organization_id=? AND app_id=? AND command_id=?",
      )
      .bind(this.c.actor.organizationId, command.appId, command.commandId)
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
    const scope = [this.c.actor.organizationId, command.appId]
    const db = this.c.database
    const predicate = " WHERE organization_id=? AND app_id=?"
    const head = await db
      .prepare(`SELECT
 (SELECT coalesce(max(sequence),0) FROM collection_events ${predicate}) AS sequence,
 (SELECT coalesce(max(version),0) FROM collection_versions ${predicate}) AS latest,
 (SELECT coalesce(max(version),0) FROM collection_publications ${predicate}) AS published`)
      .bind(...scope, ...scope, ...scope)
      .first<{ sequence: number; latest: number; published: number }>()
    if (!head) throw new Error("Missing app snapshot")
    const version = command.action === "publish" ? command.version : head.published
    const definition = version
      ? await db
          .prepare("SELECT definition_json FROM collection_versions" + predicate + " AND version=?")
          .bind(...scope, version)
          .first<string>("definition_json")
      : null
    const record =
      "recordId" in command
        ? await db
            .prepare(
              "SELECT revision,state,values_json,owner_id FROM collection_records" +
                predicate +
                " AND collection_id=? AND record_id=?",
            )
            .bind(...scope, command.collectionId, command.recordId)
            .first<{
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
    const version = command.action === "draft" ? command.expectedVersion + 1 : command.version
    const statements = [
      ...this.c.guards,
      db
        .prepare(`INSERT INTO collection_events
 (organization_id,app_id,sequence,command_id,fingerprint,actor_account_id,actor_json,reason,action,recorded_at,effective_at,snapshot_json)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(
          ...scope,
          sequence,
          command.commandId,
          fingerprint,
          actor.accountId,
          JSON.stringify(actor),
          command.reason,
          command.action,
          now,
          command.effectiveAt ?? now,
          JSON.stringify({ version, row }),
        ),
    ]
    if (command.action === "draft") {
      const fields = definition.collections.flatMap((c) =>
        c.fields.map((f) => [c.id, f.id, f.kind, f.many ? 32 : 1, f.target ?? null]),
      )
      statements.push(
        db
          .prepare("INSERT INTO collection_versions VALUES(?,?,?,?,?)")
          .bind(...scope, version, sequence, JSON.stringify(definition)),
        db
          .prepare(
            "INSERT INTO collection_fields SELECT ?,?,value->>0,?,value->>1,value->>2,value->>3,value->>4 FROM json_each(?)",
          )
          .bind(...scope, version, JSON.stringify(fields)),
      )
    } else if (command.action === "publish") {
      statements.push(
        db
          .prepare("INSERT INTO collection_publications VALUES(?,?,?,?)")
          .bind(...scope, version, sequence),
      )
      if (command.expectedPublishedVersion) {
        const raw = await db
          .prepare(
            "SELECT definition_json FROM collection_versions WHERE organization_id=? AND app_id=? AND version=?",
          )
          .bind(...scope, command.expectedPublishedVersion)
          .first<string>("definition_json")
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
