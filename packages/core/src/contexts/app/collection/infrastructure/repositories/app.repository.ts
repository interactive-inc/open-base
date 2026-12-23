import { ConflictError, ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmployeeReferencesService } from "@open-base/core/app/collection/domain/services/employee-references.service"
import { CollectionMigrationRepository } from "@open-base/core/app/collection/infrastructure/repositories/collection-migration.repository"
import { DefinitionImpactService } from "@open-base/core/app/collection/domain/services/definition-impact.service"
import {
  AppChangeEntity,
  type AppRow,
  type AppSnapshot,
} from "@open-base/core/app/collection/domain/entities/app-change.entity"
import type {
  AppActor,
  AppChangeValue,
} from "@open-base/core/app/collection/domain/values/app-change.value"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"
import { projectRecord } from "@open-base/core/app/collection/infrastructure/repositories/project-record"
import {
  collectionEvents,
  collectionFields,
  collectionPublications,
  collectionRecords,
  collectionVersions,
} from "@open-base/core/database/schema/app/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

const definitionImpactService = new DefinitionImpactService()
const employeeReferencesService = new EmployeeReferencesService()

export type AppWriteAccess = Readonly<{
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
  async receipt(
    access: AppWriteAccess,
    command: Readonly<{ appId: string; commandId: string; action: string }>,
    fingerprint: string,
  ) {
    const db = this.c.env.DB

    const receipt = toD1Statement(
      db,
      sql`SELECT fingerprint,sequence FROM ${collectionEvents} WHERE organization_id=${access.actor.organizationId} AND app_id=${command.appId} AND command_id=${command.commandId}`,
    )

    const result = await db.batch<{ fingerprint: string; sequence: number }>([
      ...access.guards,
      receipt,
    ])

    const row = result.at(-1)?.results[0]

    if (!row) {
      return null
    }

    if (row.fingerprint !== fingerprint) {
      return new ConflictError("conflict")
    }

    const audit = access.auditRead(command.appId, "replay", {
      operation: command.action,
      command_id: command.commandId,
      sequence: row.sequence,
    })

    if (!audit.length) {
      throw new Error("Missing replay audit")
    }

    await db.batch([...access.guards, ...audit])

    return { sequence: row.sequence, replayed: true }
  }
  async load(access: AppWriteAccess, command: AppChangeValue): Promise<AppSnapshot> {
    const db = this.c.env.DB
    const predicate = sql`WHERE organization_id=${access.actor.organizationId} AND app_id=${command.appId}`

    const head = await toD1Statement(
      db,
      sql`SELECT
 (SELECT coalesce(max(sequence),0) FROM ${collectionEvents} ${predicate}) AS sequence,
 (SELECT coalesce(max(version),0) FROM ${collectionVersions} ${predicate}) AS latest,
 (SELECT coalesce(max(version),0) FROM ${collectionPublications} ${predicate}) AS published`,
    ).first<{ sequence: number; latest: number; published: number }>()

    if (!head) {
      throw new Error("Missing app snapshot")
    }

    const version =
      command.operation.action === "publish" ? command.operation.version : head.published

    const definition = version
      ? await toD1Statement(
          db,
          sql`SELECT definition_json FROM ${collectionVersions} ${predicate} AND version=${version}`,
        ).first<string>("definition_json")
      : null

    const record =
      "recordId" in command.operation
        ? await toD1Statement(
            db,
            sql`SELECT revision,state,values_json,owner_id FROM ${collectionRecords} ${predicate} AND collection_id=${command.operation.collectionId} AND record_id=${command.operation.recordId}`,
          ).first<{
            revision: number
            state: AppRow["state"]
            values_json: string
            owner_id: string | null
          }>()
        : null

    return {
      ...head,
      definition: definition ? collectionRules.appDefinition.parse(JSON.parse(definition)) : null,
      row:
        record && "recordId" in command.operation
          ? {
              collectionId: command.operation.collectionId,
              recordId: command.operation.recordId,
              revision: record.revision,
              state: record.state,
              owner: record.owner_id,
              values: collectionRules.recordValues.parse(JSON.parse(record.values_json)),
            }
          : null,
    }
  }
  async save(access: AppWriteAccess, change: AppChangeEntity, fingerprint: string) {
    if (!(change instanceof AppChangeEntity) || change.actor !== access.actor) {
      return new ForbiddenError("forbidden")
    }

    const db = this.c.env.DB
    const scope = [change.actor.organizationId, change.appId]
    const app = sql`${change.actor.organizationId},${change.appId}`

    const statements = [
      ...access.guards,
      toD1Statement(
        db,
        sql`INSERT INTO ${collectionEvents}
 (organization_id,app_id,sequence,command_id,fingerprint,actor_account_id,actor_json,reason,action,recorded_at,effective_at,snapshot_json)
 VALUES(${app},${change.sequence},${change.commandId},${fingerprint},${change.actor.accountId},${JSON.stringify(change.actor)},${change.reason},${change.action},${change.now},${change.effectiveAt ?? change.now},${JSON.stringify({ version: change.version, row: change.row })})`,
      ),
    ]

    if (change.action === "draft") {
      const fields = change.definition.collections.flatMap((c) =>
        c.fields.map((f) => [c.id, f.id, f.kind, f.many ? 32 : 1, f.target ?? null]),
      )

      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionVersions} VALUES(${app},${change.version},${change.sequence},${JSON.stringify(change.definition)})`,
        ),
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionFields} SELECT ${app},value->>0,${change.version},value->>1,value->>2,value->>3,value->>4 FROM json_each(${JSON.stringify(fields)})`,
        ),
      )
    } else if (change.action === "publish") {
      statements.push(
        toD1Statement(
          db,
          sql`INSERT INTO ${collectionPublications} VALUES(${app},${change.version},${change.sequence})`,
        ),
      )

      if (change.expectedPublishedVersion) {
        const raw = await toD1Statement(
          db,
          sql`SELECT definition_json FROM ${collectionVersions} WHERE organization_id=${change.actor.organizationId} AND app_id=${change.appId} AND version=${change.expectedPublishedVersion}`,
        ).first<string>("definition_json")

        if (!raw) {
          return new ConflictError("conflict")
        }

        const previous = collectionRules.appDefinition.parse(JSON.parse(raw))

        if (change.migration) {
          const migrations = new CollectionMigrationRepository(this.c)

          const migration = await migrations.statements({
            scope,
            previous,
            definition: change.definition,
            version: change.version,
            sequence: change.sequence,
            plan: change.migration,
            canReferenceEmployees: access.canReferenceEmployees,
          })

          if (!migration) {
            return new UnprocessableError("invalid")
          }

          statements.push(...migration)
        } else if (!definitionImpactService.isCompatible(previous, change.definition)) {
          return new ConflictError("migration_required")
        }
      }
    } else {
      const collection = change.definition.collections.find(
        (c) => c.id === change.row?.collectionId,
      )

      if (!change.row || !collection) {
        return new UnprocessableError("invalid")
      }

      if (change.row.state === "active") {
        const ids = employeeReferencesService.collect(collection, change.row)

        if (ids.length && !(await access.canReferenceEmployees(ids))) {
          return new ForbiddenError("forbidden")
        }
      }

      statements.push(
        ...projectRecord(
          db,
          scope,
          change.version,
          change.sequence,
          collection,
          change.row,
          change.now,
        ),
      )
    }

    const audit = access.audit(change)

    if (!audit.length) {
      throw new Error("Missing app audit")
    }

    statements.push(...audit)

    try {
      await db.batch(statements)

      return { sequence: change.sequence, replayed: false }
    } catch (error) {
      const replay = await this.receipt(access, change, fingerprint)

      if (replay) {
        return replay
      }

      if (
        error instanceof Error &&
        /UNIQUE constraint failed: collection_|FOREIGN KEY constraint failed|app_reference_invalid|app_sequence_conflict|app_record_conflict/.test(
          error.message,
        )
      ) {
        return new ConflictError("conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
