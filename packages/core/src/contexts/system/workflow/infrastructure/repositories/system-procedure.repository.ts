import {
  systemProcedureDefinitionRevisions as revisions,
  systemProcedureDefinitions as definitions,
  systemProcedureNumbers as numbers,
} from "@open-base/core/database/schema/system/workflow/system-procedure"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, exists, sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"

type ProcedureRow = Readonly<{
  procedure_key: string
  revision: number
  title: string
  category: string
  description: string | null
  input_schema_json: string
  decision_policy_json: string
  completion_operation_key: string | null
  created_by_account_id: string
  created_at: number
}>

type SystemProcedureList = Readonly<{
  definitions: ReadonlyArray<ProcedureDefinitionEntity>
  total: number
}>

/** System手続の版とlifecycleをD1へ永続化する。 */
export class SystemProcedureRepository {
  constructor(private readonly c: Context) {}

  async find(key: ProcedureKeyValue["value"]): Promise<ProcedureDefinitionEntity | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT
             revision.procedure_key,
             revision.revision,
             revision.title,
             revision.category,
             revision.description,
             revision.input_schema_json,
             revision.decision_policy_json,
             revision.completion_operation_key,
             revision.created_by_account_id,
             revision.created_at
           FROM system_procedure_definitions AS definition
           JOIN system_procedure_definition_revisions AS revision
             ON revision.procedure_key = definition.key
            AND revision.revision = definition.current_revision
           WHERE definition.key = ${key} AND definition.status = 'active'`,
      ).first<ProcedureRow>()

      return row === null ? null : this.restore(row)
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to load system procedure", { cause })
    }
  }

  async findNumber(key: ProcedureKeyValue["value"]): Promise<number | null | Error> {
    try {
      return await toD1Statement(
        this.c.env.DB,
        sql`SELECT number FROM system_procedure_numbers WHERE procedure_key = ${key}`,
      ).first<number>("number")
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to load system procedure number", { cause })
    }
  }

  async hasProposals(key: ProcedureKeyValue["value"]): Promise<boolean | Error> {
    try {
      const found = await toD1Statement(
        this.c.env.DB,
        sql`SELECT 1 AS found FROM system_proposals WHERE procedure_key = ${key} LIMIT 1`,
      ).first<number>("found")

      return found === 1
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to inspect system procedure proposals", { cause })
    }
  }

  async findMany(input: {
    category: string | null
    limit: number
    offset: number
  }): Promise<SystemProcedureList | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT
             revision.procedure_key,
             revision.revision,
             revision.title,
             revision.category,
             revision.description,
             revision.input_schema_json,
             revision.decision_policy_json,
             revision.completion_operation_key,
             revision.created_by_account_id,
             revision.created_at
           FROM system_procedure_definitions AS definition
           JOIN system_procedure_definition_revisions AS revision
             ON revision.procedure_key = definition.key
            AND revision.revision = definition.current_revision
           WHERE definition.status = 'active'
             AND (${input.category} IS NULL OR revision.category = ${input.category})
           ORDER BY definition.key
           LIMIT ${input.limit} OFFSET ${input.offset}`,
      ).all<ProcedureRow>()

      const total = await toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS total
           FROM system_procedure_definitions AS definition
           JOIN system_procedure_definition_revisions AS revision
             ON revision.procedure_key = definition.key
            AND revision.revision = definition.current_revision
           WHERE definition.status = 'active'
             AND (${input.category} IS NULL OR revision.category = ${input.category})`,
      ).first<number>("total")

      const found: ProcedureDefinitionEntity[] = []

      for (const row of rows.results) {
        const definition = this.restore(row)

        if (definition instanceof Error) {
          return definition
        }

        found.push(definition)
      }

      return { definitions: found, total: total ?? 0 }
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list system procedures", { cause })
    }
  }

  async publish(definition: ProcedureDefinitionEntity): Promise<true | Error> {
    try {
      await this.c.env.DB.batch(
        this.preparePublish(definition).map((statement) => toD1Statement(this.c.env.DB, statement)),
      )

      return true
    } catch (cause) {
      if (isAbortedByGuard(cause, "revision_conflict") || this.isConstraintConflict(cause)) {
        return new ConflictError("revision_conflict", undefined, { cause })
      }

      return cause instanceof Error
        ? cause
        : new Error("failed to publish system procedure", { cause })
    }
  }

  /**
   * 手続きの版を公開する文。上位contextの設定と同じバッチに並べられる。初版は手続きと番号を足し、次からの版は、今の版が
   * 一つ前のまま使われていなければ `revision_conflict` でバッチを止める。
   */
  preparePublish(definition: ProcedureDefinitionEntity): ReadonlyArray<BatchStatement> {
    const database = this.c.var.database

    const revision = database.insert(revisions).values({
      procedureKey: definition.key,
      revision: definition.revision,
      title: definition.title,
      category: definition.category,
      description: definition.description,
      inputSchemaJson: definition.inputSchemaJson,
      decisionPolicyJson: definition.decisionPolicyJson,
      completionOperationKey: definition.completionOperationKey,
      createdByAccountId: definition.createdByAccountId,
      createdAt: definition.createdAt,
    })

    if (definition.revision === 1) {
      return [
        database.insert(definitions).values({
          key: definition.key,
          currentRevision: 1,
          status: "active",
          createdAt: definition.createdAt,
          updatedAt: definition.createdAt,
        }),
        database.insert(numbers).values({ procedureKey: definition.key }),
        revision,
      ]
    }

    const current = and(
      eq(definitions.key, definition.key),
      eq(definitions.status, "active"),
      eq(definitions.currentRevision, definition.revision - 1),
    )

    return [
      abortUnless({
        database,
        condition: exists(
          database.select({ key: definitions.key }).from(definitions).where(current),
        ),
        reason: "revision_conflict",
      }),
      revision,
      database
        .update(definitions)
        .set({ currentRevision: definition.revision, updatedAt: definition.createdAt })
        .where(current),
    ]
  }

  async retire(input: {
    key: ProcedureKeyValue["value"]
    expectedRevision: number
    retiredAt: Date
  }): Promise<true | Error> {
    try {
      const existing = await toD1Statement(
        this.c.env.DB,
        sql`SELECT current_revision, status FROM system_procedure_definitions WHERE key = ${input.key}`,
      ).first<{ current_revision: number; status: "active" | "retired" }>()

      if (existing === null || existing.status === "retired") {
        return new NotFoundError("not_found")
      }

      if (existing.current_revision !== input.expectedRevision) {
        return new ConflictError("revision_conflict")
      }

      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_procedure_definitions
             SET status = 'retired', updated_at = ${input.retiredAt.getTime()}
             WHERE key = ${input.key} AND status = 'active' AND current_revision = ${input.expectedRevision}`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      ])

      return true
    } catch (cause) {
      if (isAbortedByGuard(cause)) {
        return new ConflictError("revision_conflict", undefined, { cause })
      }

      return cause instanceof Error
        ? cause
        : new Error("failed to retire system procedure", { cause })
    }
  }

  private restore(row: ProcedureRow): ProcedureDefinitionEntity | Error {
    try {
      if (!AccountIdValue.isValid(row.created_by_account_id)) {
        return new InvalidSystemProposalError("invalid_shape")
      }

      return ProcedureDefinitionEntity.create({
        key: row.procedure_key,
        revision: row.revision,
        title: row.title,
        category: row.category,
        description: row.description,
        inputSchema: JSON.parse(row.input_schema_json),
        decisionPolicy: JSON.parse(row.decision_policy_json),
        completionOperationKey: row.completion_operation_key,
        createdByAccountId: row.created_by_account_id,
        createdAt: new Date(row.created_at),
      })
    } catch (cause) {
      return new InvalidSystemProposalError("invalid_json", { cause })
    }
  }

  private isConstraintConflict(cause: unknown): boolean {
    return (
      cause instanceof Error &&
      (cause.message.includes("UNIQUE constraint failed") ||
        cause.message.includes("invalid system procedure revision"))
    )
  }
}
