import { sql } from "drizzle-orm"
import {
  routineDefinitions,
  routineRuns,
} from "@open-base/core/database/schema/work/routine/routines"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { z } from "zod"
import type {
  definitionInput,
  definitionQuery,
  executionInput,
  executionQuery,
} from "@open-base/core/work/routine/domain/work-input"
import { WorkExecutionConflict } from "@open-base/core/work/routine/domain/errors"

type StorageContext = Readonly<{
  database: D1Database
  accountId: string
  machine: boolean
  now: Date
  guards: ReadonlyArray<D1PreparedStatement>
  audit: (
    target: string,
    id: string,
    revision: number,
    action?: string,
  ) => ReadonlyArray<D1PreparedStatement>
}>

export class WorkExecutionRepository {
  constructor(private readonly c: StorageContext) {}

  async definitions(query: z.infer<typeof definitionQuery>) {
    const statement = toD1Statement(
      this.c.database,
      sql`
      SELECT id, revision, snapshot_json, recorded_at FROM ${routineDefinitions} definition
      WHERE 1
        ${query.slug === undefined ? sql`` : sql`AND slug = ${query.slug}`}
        ${query.tag === undefined ? sql`` : sql`AND EXISTS (SELECT 1 FROM json_each(snapshot_json, '$.tags') WHERE value = ${query.tag})`}
        AND revision = coalesce(${query.revision ?? null}, (SELECT max(latest.revision) FROM ${routineDefinitions} latest WHERE latest.slug = definition.slug))
      ORDER BY slug LIMIT ${query.limit} OFFSET ${query.offset}
    `,
    )
    return this.read(statement)
  }

  async executions(query: z.infer<typeof executionQuery>) {
    const statement = toD1Statement(
      this.c.database,
      sql`
      SELECT run.agent_id, run.reporter_account_id, run.definition_id, run.received_at, run.snapshot_json, definition.owner_employee_id
      FROM ${routineRuns} run JOIN ${routineDefinitions} definition
        ON definition.id = run.definition_id AND definition.revision = run.definition_revision
      WHERE 1
        ${query.slug === undefined ? sql`` : sql`AND definition.slug = ${query.slug}`}
        ${query.agent_id === undefined ? sql`` : sql`AND run.agent_id = ${query.agent_id}`}
        ${query.tag === undefined ? sql`` : sql`AND EXISTS (SELECT 1 FROM json_each(definition.snapshot_json, '$.tags') WHERE value = ${query.tag})`}
        ${
          query.reference_kind === undefined
            ? sql``
            : sql`AND EXISTS (SELECT 1 FROM json_each(run.snapshot_json, '$.references') reference
          WHERE json_extract(reference.value, '$.kind') = ${query.reference_kind} AND json_extract(reference.value, '$.id') = ${query.reference_id ?? null})`
        }
        ${query.since === undefined ? sql`` : sql`AND json_extract(run.snapshot_json, '$.started_at') >= ${query.since}`}
      ORDER BY run.received_at DESC, run.reporter_account_id, run.id LIMIT ${query.limit} OFFSET ${query.offset}
    `,
    )
    return this.read(statement)
  }

  async saveDefinition(input: z.infer<typeof definitionInput>) {
    const db = this.c.database
    const revision = input.expected_revision + 1
    const snapshot = JSON.stringify(input)
    const id = crypto.randomUUID()
    // 定義の識別子は最初の版で決まり、以後の版はそれを引き継ぐ。
    const write = toD1Statement(
      db,
      sql`
      INSERT INTO ${routineDefinitions} (id, slug, revision, agent_id, owner_employee_id, status, snapshot_json, actor_account_id, recorded_at)
      VALUES (coalesce((SELECT id FROM ${routineDefinitions} WHERE slug = ${input.slug} AND revision = 1), ${id}),
        ${input.slug}, ${revision}, ${input.agent_id}, ${input.owner_employee_id}, ${input.status}, ${snapshot}, ${this.c.accountId}, ${this.c.now.toISOString()})
    `,
    )
    const replay = toD1Statement(
      db,
      sql`
      SELECT id, revision, snapshot_json FROM ${routineDefinitions}
      WHERE slug = ${input.slug} AND revision = ${revision} AND actor_account_id = ${this.c.accountId}
    `,
    )
    return this.write({
      write,
      replay,
      snapshot,
      audit: this.c.audit("work_definition", input.slug, revision),
    })
  }

  async record(input: z.infer<typeof executionInput>) {
    const db = this.c.database
    const snapshot = JSON.stringify(input)
    const account = this.c.accountId
    const machine = Number(this.c.machine)
    const corrects = input.corrects_id ?? null
    // 定義が有効な最新版で、機械は自分の担当の定義だけに記録できる。条件に合わないと definition_id が NULL になり、追記は失敗する。
    const write = toD1Statement(
      db,
      sql`
      INSERT INTO ${routineRuns} (reporter_account_id, agent_id, id, definition_id, definition_revision, snapshot_json, received_at)
      VALUES (
        ${account},
        CASE WHEN ${machine} = 1 THEN (SELECT principal.id FROM system_principals principal
          WHERE principal.account_id = ${account} AND principal.kind = 'agent') END,
        ${input.id},
        (SELECT definition.id FROM ${routineDefinitions} definition
         WHERE definition.slug = ${input.slug} AND definition.revision = ${input.definition_revision} AND definition.status = 'active'
           AND (${machine} = 0 OR EXISTS (SELECT 1 FROM system_principals principal
             WHERE principal.id = definition.agent_id AND principal.account_id = ${account} AND principal.kind = 'agent'))
           AND NOT EXISTS (SELECT 1 FROM ${routineDefinitions} later WHERE later.slug = ${input.slug} AND later.revision > ${input.definition_revision})
           AND (${corrects} IS NULL OR EXISTS (SELECT 1 FROM ${routineRuns} prior
             WHERE prior.id = ${corrects} AND prior.reporter_account_id = ${account} AND prior.definition_id = definition.id))),
        ${input.definition_revision}, ${snapshot}, ${this.c.now.toISOString()})
    `,
    )
    const replay = toD1Statement(
      db,
      sql`
      SELECT run.id, run.definition_revision AS revision, run.snapshot_json FROM ${routineRuns} run
      WHERE run.reporter_account_id = ${account} AND run.id = ${input.id}
    `,
    )
    return this.write({
      write,
      replay,
      snapshot,
      audit: this.c.audit("work_execution", input.id, input.definition_revision),
    })
  }

  /**
   * 実行履歴のない業務定義を全revisionごと削除する。
   * 最新revisionが一致しないとき、または実行履歴があるときは消さない。
   */
  async deleteDefinition(slug: string, expectedRevision: number) {
    const db = this.c.database
    const remove = toD1Statement(
      db,
      sql`
      DELETE FROM ${routineDefinitions}
      WHERE slug = ${slug}
        AND (SELECT max(latest.revision) FROM ${routineDefinitions} latest WHERE latest.slug = ${slug}) = ${expectedRevision}
        AND NOT EXISTS (SELECT 1 FROM ${routineRuns} run
          WHERE run.definition_id = ${routineDefinitions}.id)
    `,
    )
    const results = await db.batch([
      ...this.c.guards,
      remove,
      ...this.c.audit(
        "work_definition",
        slug,
        expectedRevision,
        "work_execution.definition_deleted",
      ),
    ])
    const deleted = results[this.c.guards.length]?.meta.changes ?? 0
    if (deleted > 0) return { slug, deleted_revisions: deleted }
    const [state] = await db.batch<{ revision: number | null; runs: number }>([
      toD1Statement(
        db,
        sql`
        SELECT (SELECT max(revision) FROM ${routineDefinitions} WHERE slug = ${slug}) AS revision,
          (SELECT count(*) FROM ${routineRuns} run WHERE run.definition_id IN
            (SELECT id FROM ${routineDefinitions} WHERE slug = ${slug})) AS runs
      `,
      ),
      ...this.c.guards,
    ])
    const current = state?.results[0]
    if (current?.revision == null) return null
    throw new WorkExecutionConflict(
      current.runs > 0 ? "work_execution_definition_has_runs" : "work_execution_conflict",
    )
  }

  private async write(input: {
    write: D1PreparedStatement
    replay: D1PreparedStatement
    snapshot: string
    audit: ReadonlyArray<D1PreparedStatement>
  }) {
    const db = this.c.database
    try {
      const [result] = await db.batch<{ id: string; revision: number }>([
        ...this.c.guards,
        input.write,
        ...input.audit,
      ])
      if (!result?.success) throw new Error("write failed")
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !/constraint|work_execution_definition_conflict/i.test(error.message)
      )
        throw error
    }
    const [result] = await db.batch<{ id: string; revision: number; snapshot_json: string }>([
      input.replay,
      ...this.c.guards,
    ])
    const prior = result?.results[0]
    if (prior?.snapshot_json !== input.snapshot)
      throw new WorkExecutionConflict("work_execution_conflict")
    return { id: prior.id, revision: prior.revision }
  }

  private async read(statement: D1PreparedStatement) {
    const [result] = await this.c.database.batch<
      { snapshot_json: string } & Record<string, unknown>
    >([statement, ...this.c.guards])
    if (!result?.success) throw new Error("read failed")
    return result.results.map(({ snapshot_json, ...metadata }) => ({
      ...JSON.parse(snapshot_json),
      ...metadata,
    }))
  }
}
