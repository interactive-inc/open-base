import { ConflictError, ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CollectionMigrationRepository } from "@open-base/core/collection/collection/infrastructure/repositories/collection-migration.repository"
import { DefinitionImpactService } from "@open-base/core/collection/collection/domain/services/definition-impact.service"
import { AppEntity } from "@open-base/core/collection/collection/domain/entities/app.entity"
import { AppChangeEntity } from "@open-base/core/collection/collection/domain/entities/app-change.entity"
import { RecordEntity } from "@open-base/core/collection/collection/domain/entities/record.entity"
import type { AppChangeValue } from "@open-base/core/collection/collection/domain/values/app-change.value"
import { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import type { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"
import { RecordValuesValue } from "@open-base/core/collection/collection/domain/values/record-values.value"
import type { AppWriteAccess } from "@open-base/core/collection/collection/infrastructure/repositories/app-write-access"
import {
  collectionEmployeeLinks,
  collectionEvents,
  collectionFields,
  collectionPublications,
  collectionRecordLinks,
  collectionRecords,
  collectionValues,
  collectionVersions,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

const definitionImpactService = new DefinitionImpactService()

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
  async load(access: AppWriteAccess, command: AppChangeValue): Promise<AppEntity> {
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
            state: "active" | "closed" | "void"
            values_json: string
            owner_id: string | null
          }>()
        : null

    return new AppEntity({
      sequence: head.sequence,
      latest: head.latest,
      published: head.published,
      definition: definition ? AppDefinitionValue.restore(definition) : null,
      record:
        record && "recordId" in command.operation
          ? new RecordEntity({
              collectionId: command.operation.collectionId,
              recordId: command.operation.recordId,
              revision: record.revision,
              state: record.state,
              values: RecordValuesValue.restore(record.values_json),
              owner: record.owner_id,
            })
          : null,
    })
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
 VALUES(${app},${change.sequence},${change.commandId},${fingerprint},${change.actor.accountId},${JSON.stringify(change.actor)},${change.reason},${change.action},${change.now},${change.effectiveAt ?? change.now},${JSON.stringify({ version: change.version, row: change.record && this.toRow(change.record) })})`,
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

        const previous = AppDefinitionValue.restore(raw)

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
      const collection = change.definition.findCollection(change.record?.collectionId)

      if (!change.record || !collection) {
        return new UnprocessableError("invalid")
      }

      if (change.record.state === "active") {
        const ids = change.record.employeeIdsIn(collection)

        if (ids.length && !(await access.canReferenceEmployees(ids))) {
          return new ForbiddenError("forbidden")
        }
      }

      statements.push(...this.recordStatements(change, collection, change.record))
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

  /** 履歴に残す記録の形。項目の順番も保存した履歴に合わせる。 */
  private toRow(record: RecordEntity) {
    return {
      collectionId: record.collectionId,
      recordId: record.recordId,
      revision: record.revision,
      state: record.state,
      values: record.values.fields,
      owner: record.owner,
    }
  }

  /** 記録の今の版と、検索に使う値と参照の行を、丸ごと入れ替える文。 */
  private recordStatements(
    change: AppChangeEntity,
    collection: CollectionDefinitionValue,
    record: RecordEntity,
  ) {
    const source = record.indexIn(collection)

    const predicate = sql`organization_id=${change.actor.organizationId} AND app_id=${change.appId} AND collection_id=${record.collectionId} AND record_id=${record.recordId}`
    const key = sql`${change.actor.organizationId},${change.appId},${record.collectionId},${record.recordId},${change.version}`

    return [
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${collectionRecordLinks} WHERE ${predicate}`),
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${collectionEmployeeLinks} WHERE ${predicate}`),
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${collectionValues} WHERE ${predicate}`),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${collectionRecords}(organization_id,app_id,collection_id,record_id,version,revision,sequence,owner_id,state,values_json,created_at,ended_at)
 VALUES(${key},${record.revision},${change.sequence},${record.owner},${record.state},${JSON.stringify(record.values.fields)},${change.now},${record.state === "active" ? null : change.now}) ON CONFLICT(organization_id,app_id,collection_id,record_id)
 DO UPDATE SET version=excluded.version,revision=excluded.revision,sequence=excluded.sequence,
 owner_id=excluded.owner_id,state=excluded.state,values_json=excluded.values_json,ended_at=excluded.ended_at`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${collectionValues} SELECT ${key},value->>0,value->>1,value->>2,value->>3 FROM json_each(${JSON.stringify(source.values)})`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${collectionRecordLinks} SELECT ${key},value->>0,value->>1,value->>2,value->>3 FROM json_each(${JSON.stringify(source.links)})`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${collectionEmployeeLinks} SELECT ${key},value->>0,value->>1,value->>2 FROM json_each(${JSON.stringify(source.employees)})`,
      ),
    ]
  }
}
