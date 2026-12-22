import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/utils"
import { sql } from "drizzle-orm"
import {
  routineDefinitions,
  routineRuns,
} from "@open-base/core/database/schema/work/routine/routines"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { z } from "zod"
import type {
  definitionInput,
  definitionQuery,
  executionInput,
  executionQuery,
} from "@open-base/core/work/routine/interface/work-input"
import { WorkExecutionConflict } from "@open-base/core/work/routine/domain/errors"

export type RoutineAccess = Readonly<{
  accountId: string
  machine: boolean
  now: Date
  guards: ReadonlyArray<D1PreparedStatement>
  audit: (
    target: string,
    id: string,
    revision: number,
    action?: string,
    details?: Readonly<Record<string, unknown>>,
  ) => ReadonlyArray<D1PreparedStatement>
}>

export class WorkExecutionRepository {
  constructor(private readonly c: Context) {}

  async definitions(access: RoutineAccess, query: z.infer<typeof definitionQuery>) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`
      SELECT id, revision, snapshot_json, recorded_at FROM ${routineDefinitions} definition
      WHERE 1
        ${query.slug === undefined ? sql`` : sql`AND slug = ${query.slug}`}
        ${query.tag === undefined ? sql`` : sql`AND EXISTS (SELECT 1 FROM json_each(snapshot_json, '$.tags') WHERE value = ${query.tag})`}
        AND revision = coalesce(${query.revision ?? null}, (SELECT max(latest.revision) FROM ${routineDefinitions} latest WHERE latest.slug = definition.slug))
      ORDER BY slug LIMIT ${query.limit} OFFSET ${query.offset}
    `,
    )
    return this.read(access, statement)
  }

  async executions(access: RoutineAccess, query: z.infer<typeof executionQuery>) {
    const statement = toD1Statement(
      this.c.env.DB,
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
    return this.read(access, statement)
  }

  async saveDefinition(access: RoutineAccess, input: z.infer<typeof definitionInput>) {
    const db = this.c.env.DB
    const revision = input.expected_revision + 1
    const snapshot = JSON.stringify(input)
    const id = this.c.var.uuid()
    // 定義の識別子は最初の版で決まり、以後の版はそれを引き継ぐ。
    const write = toD1Statement(
      db,
      sql`
      INSERT INTO ${routineDefinitions} (id, slug, revision, agent_id, owner_employee_id, status, snapshot_json, actor_account_id, recorded_at)
      VALUES (coalesce((SELECT id FROM ${routineDefinitions} WHERE slug = ${input.slug} AND revision = 1), ${id}),
        ${input.slug}, ${revision}, ${input.agent_id}, ${input.owner_employee_id}, ${input.status}, ${snapshot}, ${access.accountId}, ${access.now.toISOString()})
    `,
    )
    const replay = toD1Statement(
      db,
      sql`
      SELECT id, revision, snapshot_json FROM ${routineDefinitions}
      WHERE slug = ${input.slug} AND revision = ${revision} AND actor_account_id = ${access.accountId}
    `,
    )
    return this.write(access, {
      write,
      replay,
      snapshot,
      audit: access.audit("work_definition", input.slug, revision),
    })
  }

  async record(access: RoutineAccess, input: z.infer<typeof executionInput>) {
    const db = this.c.env.DB
    const snapshot = JSON.stringify(input)
    const account = access.accountId
    const machine = Number(access.machine)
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
        ${input.definition_revision}, ${snapshot}, ${access.now.toISOString()})
    `,
    )
    // 再送には報告した版を返す。定義の置き換えで付け替えた実行も、報告した時の応答と同じになる。
    const replay = toD1Statement(
      db,
      sql`
      SELECT run.id, json_extract(run.snapshot_json, '$.definition_revision') AS revision, run.snapshot_json FROM ${routineRuns} run
      WHERE run.reporter_account_id = ${account} AND run.id = ${input.id}
    `,
    )
    return this.write(access, {
      write,
      replay,
      snapshot,
      audit: access.audit("work_execution", input.id, input.definition_revision),
    })
  }

  /**
   * 業務定義を全revisionごと削除する。最新revisionが一致しないときは消さない。実行履歴のある定義は、`withRuns` を指定した
   * ときだけ実行履歴ごと消す。読んだ時の最新revisionと実行履歴の件数を削除と同じバッチで確かめ、間に版か実行が足されて
   * いれば消さない。消した実行履歴の件数は監査に残す。
   */
  async deleteDefinition(
    access: RoutineAccess,
    slug: string,
    expectedRevision: number,
    withRuns = false,
  ) {
    const db = this.c.env.DB
    const state = (
      await db.batch<{ revision: number | null; runs: number }>([
        toD1Statement(
          db,
          sql`
        SELECT (SELECT max(revision) FROM ${routineDefinitions} WHERE slug = ${slug}) AS revision,
          (SELECT count(*) FROM ${routineRuns} run WHERE run.definition_id IN
            (SELECT id FROM ${routineDefinitions} WHERE slug = ${slug})) AS runs
      `,
        ),
        ...access.guards,
      ])
    )[0]
    const current = state?.results[0]
    if (current?.revision == null) return null
    if (current.runs > 0 && !withRuns)
      throw new WorkExecutionConflict("work_execution_definition_has_runs")
    if (current.revision !== expectedRevision)
      throw new WorkExecutionConflict("work_execution_conflict")
    const unchanged = batchGuard(
      db,
      sql`(SELECT max(revision) FROM ${routineDefinitions} WHERE slug = ${slug}) = ${expectedRevision}
        AND (SELECT count(*) FROM ${routineRuns} run WHERE run.definition_id IN
          (SELECT id FROM ${routineDefinitions} WHERE slug = ${slug})) = ${current.runs}`,
    )
    const head = [
      ...access.guards,
      unchanged,
      toD1Statement(
        db,
        sql`DELETE FROM ${routineRuns} WHERE definition_id IN
          (SELECT id FROM ${routineDefinitions} WHERE slug = ${slug})`,
      ),
    ]
    try {
      const results = await db.batch([
        ...head,
        toD1Statement(db, sql`DELETE FROM ${routineDefinitions} WHERE slug = ${slug}`),
        ...access.audit(
          "work_definition",
          slug,
          expectedRevision,
          "work_execution.definition_deleted",
          { deleted_runs: current.runs },
        ),
      ])
      return {
        slug,
        deleted_revisions: results[head.length]?.meta.changes ?? 0,
        deleted_runs: results[head.length - 1]?.meta.changes ?? 0,
      }
    } catch (error) {
      if (error instanceof Error && /malformed JSON|retained/i.test(error.message))
        throw new WorkExecutionConflict("work_execution_conflict")
      throw error
    }
  }

  /**
   * 業務定義 `slug` を別の定義 `targetSlug` に置き換える。`slug` の実行履歴を全て `targetSlug` の最新の版へ付け替え、
   * `slug` を全revisionごと消す。同じ定義どうし、移す先が無いか利用停止の定義は断る。読んだ時の両方の最新revisionと
   * `slug` の実行履歴の件数を、付け替えと削除と同じバッチで確かめ、間に版か実行が足されていれば何もしない。実行履歴が
   * 報告した内容（`slug` と `definition_revision`）は変えず、移した件数と移す先の版は監査に残す。
   */
  async replaceDefinition(
    props: Readonly<{
      access: RoutineAccess
      slug: string
      expected_revision: number
      target_slug: string
      target_expected_revision: number
    }>,
  ) {
    if (props.slug === props.target_slug)
      throw new WorkExecutionConflict("work_execution_replace_same_definition")
    const db = this.c.env.DB
    const latest = (value: string) =>
      sql`(SELECT max(revision) FROM ${routineDefinitions} WHERE slug = ${value})`
    const runs = sql`(SELECT count(*) FROM ${routineRuns} run WHERE run.definition_id IN
      (SELECT id FROM ${routineDefinitions} WHERE slug = ${props.slug}))`
    const state = await db.batch<{
      revision: number | null
      runs: number
      target_id: string | null
      target_revision: number | null
      target_status: string | null
    }>([
      toD1Statement(
        db,
        sql`
        SELECT ${latest(props.slug)} AS revision, ${runs} AS runs,
          target.id AS target_id, target.revision AS target_revision, target.status AS target_status
        FROM (SELECT 1) LEFT JOIN ${routineDefinitions} target
          ON target.slug = ${props.target_slug} AND target.revision = ${latest(props.target_slug)}
      `,
      ),
      ...props.access.guards,
    ])
    const current = state[0]?.results[0]
    if (current?.revision == null) return null
    if (current.target_id == null || current.target_revision == null)
      throw new WorkExecutionConflict("work_execution_replace_target_not_found")
    if (current.target_status !== "active")
      throw new WorkExecutionConflict("work_execution_replace_target_retired")
    if (
      current.revision !== props.expected_revision ||
      current.target_revision !== props.target_expected_revision
    )
      throw new WorkExecutionConflict("work_execution_conflict")
    const unchanged = batchGuard(
      db,
      sql`${latest(props.slug)} = ${props.expected_revision} AND ${runs} = ${current.runs}
        AND EXISTS (SELECT 1 FROM ${routineDefinitions} target
          WHERE target.slug = ${props.target_slug} AND target.id = ${current.target_id}
            AND target.revision = ${props.target_expected_revision} AND target.status = 'active'
            AND ${latest(props.target_slug)} = ${props.target_expected_revision})`,
    )
    const head = [
      ...props.access.guards,
      unchanged,
      toD1Statement(
        db,
        sql`UPDATE ${routineRuns} SET definition_id = ${current.target_id},
          definition_revision = ${props.target_expected_revision}
          WHERE definition_id IN (SELECT id FROM ${routineDefinitions} WHERE slug = ${props.slug})`,
      ),
    ]
    try {
      const results = await db.batch([
        ...head,
        toD1Statement(db, sql`DELETE FROM ${routineDefinitions} WHERE slug = ${props.slug}`),
        ...props.access.audit(
          "work_definition",
          props.slug,
          props.expected_revision,
          "work_execution.definition_replaced",
          {
            replaced_by: props.target_slug,
            replaced_by_revision: props.target_expected_revision,
            moved_runs: current.runs,
          },
        ),
      ])
      return {
        slug: props.slug,
        replaced_by: props.target_slug,
        replaced_by_revision: props.target_expected_revision,
        moved_runs: results[head.length - 1]?.meta.changes ?? 0,
        deleted_revisions: results[head.length]?.meta.changes ?? 0,
      }
    } catch (error) {
      if (error instanceof Error && /malformed JSON|retained|immutable/i.test(error.message))
        throw new WorkExecutionConflict("work_execution_conflict")
      throw error
    }
  }

  /**
   * 実行履歴を一件消す。実行の記録は版を持たず書き換えられないので、比べる版は無い。他の実行が訂正として参照している
   * 実行は消さず、先に訂正の実行を消す。実行が残っていて参照が無いことは削除と同じバッチでも確かめ、間に消されたか
   * 訂正が足されていれば消さない。
   */
  async deleteRun(access: RoutineAccess, reporterAccountId: string, id: string) {
    const db = this.c.env.DB
    const state = (
      await db.batch<{ definition_revision: number; corrections: number }>([
        toD1Statement(
          db,
          sql`
        SELECT run.definition_revision,
          (SELECT count(*) FROM ${routineRuns} later
            WHERE later.reporter_account_id = run.reporter_account_id
              AND json_extract(later.snapshot_json, '$.corrects_id') = run.id) AS corrections
        FROM ${routineRuns} run WHERE run.reporter_account_id = ${reporterAccountId} AND run.id = ${id}
      `,
        ),
        ...access.guards,
      ])
    )[0]
    const current = state?.results[0]
    if (!current) return null
    if (current.corrections > 0)
      throw new WorkExecutionConflict("work_execution_run_has_corrections")
    const head = [
      ...access.guards,
      batchGuard(
        db,
        sql`EXISTS (SELECT 1 FROM ${routineRuns} run
            WHERE run.reporter_account_id = ${reporterAccountId} AND run.id = ${id})
          AND NOT EXISTS (SELECT 1 FROM ${routineRuns} later
            WHERE later.reporter_account_id = ${reporterAccountId}
              AND json_extract(later.snapshot_json, '$.corrects_id') = ${id})`,
      ),
    ]
    try {
      const results = await db.batch([
        ...head,
        toD1Statement(
          db,
          sql`DELETE FROM ${routineRuns} WHERE reporter_account_id = ${reporterAccountId} AND id = ${id}`,
        ),
        ...access.audit(
          "work_execution",
          id,
          current.definition_revision,
          "work_execution.run_deleted",
          { reporter_account_id: reporterAccountId },
        ),
      ])
      return {
        id,
        reporter_account_id: reporterAccountId,
        deleted_runs: results[head.length]?.meta.changes ?? 0,
      }
    } catch (error) {
      if (error instanceof Error && /malformed JSON/i.test(error.message))
        throw new WorkExecutionConflict("work_execution_conflict")
      throw error
    }
  }

  private async write(
    access: RoutineAccess,
    input: {
      write: D1PreparedStatement
      replay: D1PreparedStatement
      snapshot: string
      audit: ReadonlyArray<D1PreparedStatement>
    },
  ) {
    const db = this.c.env.DB
    try {
      const result = (
        await db.batch<{ id: string; revision: number }>([
          ...access.guards,
          input.write,
          ...input.audit,
        ])
      )[0]
      if (!result?.success) throw new Error("write failed")
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !/constraint|work_execution_definition_conflict/i.test(error.message)
      )
        throw error
    }
    const result = (
      await db.batch<{ id: string; revision: number; snapshot_json: string }>([
        input.replay,
        ...access.guards,
      ])
    )[0]
    const prior = result?.results[0]
    if (prior?.snapshot_json !== input.snapshot)
      throw new WorkExecutionConflict("work_execution_conflict")
    return { id: prior.id, revision: prior.revision }
  }

  private async read(access: RoutineAccess, statement: D1PreparedStatement) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string } & Record<string, unknown>>([
        statement,
        ...access.guards,
      ])
    )[0]
    if (!result?.success) throw new Error("read failed")
    return result.results.map((source) => ({
      ...JSON.parse(source.snapshot_json),
      ...omitKeys(source, ["snapshot_json"]),
    }))
  }
}
