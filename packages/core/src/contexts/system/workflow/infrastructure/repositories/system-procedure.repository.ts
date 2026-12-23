import type { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { z } from "zod"

const zAccountId = z.uuid().brand<"AccountId">()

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
type OperationOptions = Readonly<{
  publishGuards?: ReadonlyArray<D1PreparedStatement>
  publishEffects?: ReadonlyArray<D1PreparedStatement>
}>

/** System手続の版とlifecycleをD1へ永続化する。 */
export class SystemProcedureRepository {
  constructor(private readonly c: Context) {}

  withGuards(options: OperationOptions) {
    return Object.freeze({
      find: this.find.bind(this),
      findNumber: this.findNumber.bind(this),
      hasProposals: this.hasProposals.bind(this),
      findMany: this.findMany.bind(this),
      publish: this.publish.bind(this, options),
      preparePublishStatements: this.preparePublishStatements.bind(this),
      retire: this.retire.bind(this),
    })
  }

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

      const definitions: ProcedureDefinitionEntity[] = []

      for (const row of rows.results) {
        const definition = this.restore(row)

        if (definition instanceof Error) {
          return definition
        }

        definitions.push(definition)
      }

      return { definitions, total: total ?? 0 }
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list system procedures", { cause })
    }
  }

  async publish(
    options: OperationOptions,
    definition: ProcedureDefinitionEntity,
    expectedRevision: number,
  ): Promise<true | Error> {
    try {
      await this.c.env.DB.batch([
        ...(options.publishGuards ?? []),
        ...this.preparePublishStatements(definition, expectedRevision),
        ...(options.publishEffects ?? []),
      ])

      return true
    } catch (cause) {
      if (isAbortedByGuard(cause) || this.isConstraintConflict(cause)) {
        return new ConflictError("revision_conflict", undefined, { cause })
      }

      return cause instanceof Error
        ? cause
        : new Error("failed to publish system procedure", { cause })
    }
  }

  /** 上位contextの設定と同じbatchへ、変更不能な規程版の公開を合成する。 */
  preparePublishStatements(
    definition: ProcedureDefinitionEntity,
    expectedRevision: number,
  ): ReadonlyArray<D1PreparedStatement> {
    if (
      !Number.isSafeInteger(expectedRevision) ||
      expectedRevision < 0 ||
      definition.revision !== expectedRevision + 1
    ) {
      throw new Error("invalid procedure revision")
    }

    return expectedRevision === 0
      ? this.prepareInitialPublish(definition)
      : this.prepareRevisionPublish(definition, expectedRevision)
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

  private prepareInitialPublish(
    definition: ProcedureDefinitionEntity,
  ): ReadonlyArray<D1PreparedStatement> {
    return [
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_procedure_definitions
             (key, current_revision, status, created_at, updated_at)
           VALUES (${definition.key}, 1, 'active', ${definition.createdAt.getTime()}, ${definition.createdAt.getTime()})`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_procedure_numbers (procedure_key) VALUES (${definition.key})`,
      ),
      this.prepareRevisionInsert(definition, false),
    ]
  }

  private prepareRevisionPublish(
    definition: ProcedureDefinitionEntity,
    expectedRevision: number,
  ): ReadonlyArray<D1PreparedStatement> {
    return [
      this.prepareRevisionInsert(definition, true, expectedRevision),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_procedure_definitions
           SET current_revision = ${definition.revision}, updated_at = ${definition.createdAt.getTime()}
           WHERE key = ${definition.key} AND status = 'active' AND current_revision = ${expectedRevision}`,
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]
  }

  private prepareRevisionInsert(
    definition: ProcedureDefinitionEntity,
    conditional: boolean,
    expectedRevision = 0,
  ): D1PreparedStatement {
    const condition = conditional
      ? sql` WHERE EXISTS (
            SELECT 1 FROM system_procedure_definitions
            WHERE key = ${definition.key} AND status = 'active' AND current_revision = ${expectedRevision}
          )`
      : sql``

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO system_procedure_definition_revisions
           (procedure_key, revision, title, category, description, input_schema_json,
            decision_policy_json, completion_operation_key, created_by_account_id, created_at)
         SELECT ${definition.key}, ${definition.revision}, ${definition.title}, ${definition.category}, ${definition.description}, ${definition.inputSchemaJson}, ${definition.decisionPolicyJson}, ${definition.completionOperationKey}, ${definition.createdByAccountId}, ${definition.createdAt.getTime()}${condition}`,
    )
  }

  private restore(row: ProcedureRow): ProcedureDefinitionEntity | Error {
    try {
      const accountId = zAccountId.safeParse(row.created_by_account_id)

      if (!accountId.success) {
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
        createdByAccountId: accountId.data,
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
