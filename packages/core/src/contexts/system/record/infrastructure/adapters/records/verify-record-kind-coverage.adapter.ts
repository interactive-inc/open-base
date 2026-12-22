import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { RecordSourceFreezeRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-source-freeze.repository"
import { RecordCoveragePageEntity } from "@open-base/core/system/record/domain/entities/record-coverage-page.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>
type Scope = Readonly<{
  freezeId: string
  recordKind: string
  sourceNamespace: string
  ownerContext: string
  purpose: string
}>
function chainSql(p: Scope) {
  return sql`WITH pages AS (
  SELECT * FROM system_record_coverage_pages WHERE freeze_id=${p.freezeId} AND record_kind=${p.recordKind}
), entry_counts AS (
  SELECT page_id,count(*) AS record_count FROM system_record_coverage_entries
  WHERE freeze_id=${p.freezeId} AND record_kind=${p.recordKind} GROUP BY page_id
), terminal AS (
  SELECT * FROM pages ORDER BY sequence DESC LIMIT 1
), totals AS (
  SELECT count(*) AS page_count, coalesce(sum(json_array_length(snapshot_json,'$.records')),0) AS record_count FROM pages
)
SELECT terminal.snapshot_json,terminal.digest,totals.page_count,totals.record_count
FROM terminal,totals WHERE terminal.next_cursor IS NULL
AND terminal.sequence=totals.page_count
AND NOT EXISTS (
  SELECT 1 FROM pages current LEFT JOIN pages previous ON previous.sequence=current.sequence-1
  LEFT JOIN entry_counts counts ON counts.page_id=current.id
  WHERE json_extract(current.snapshot_json,'$.sourceNamespace') IS NOT ${p.sourceNamespace}
    OR json_extract(current.snapshot_json,'$.ownerContext') IS NOT ${p.ownerContext}
    OR json_extract(current.snapshot_json,'$.purpose') IS NOT ${p.purpose}
    OR (current.sequence=1 AND (current.after_cursor IS NOT NULL OR current.previous_digest IS NOT NULL))
    OR (current.sequence>1 AND (previous.id IS NULL OR previous.next_cursor IS NULL
      OR current.previous_digest IS NOT previous.digest OR current.after_cursor IS NOT previous.next_cursor))
    OR coalesce(counts.record_count,0) != json_array_length(current.snapshot_json,'$.records')
)`
}

/** 一つの記録種別の照合が先頭から終端まで連続することを検査する。本文・添付の再検証や撤去許可は行わない。 */
export class VerifyRecordKindCoverageAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async verify(options: OperationOptions, input: unknown) {
    const parsed = z
      .strictObject({
        freezeId: z.uuid(),
        sourceNamespace: z.string().regex(/^\S{1,255}$/),
        ownerContext: z.string().regex(/^[a-z][a-z0-9-]{0,99}$/),
        recordKind: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
        purpose: z.string().trim().min(1).max(255),
      })
      .safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    if (options.assertions.length === 0) {
      return new Error("coverage authorization required")
    }

    const scope = parsed.data

    const generation = await new RecordSourceFreezeRepository(this.c).prepareActiveGeneration(
      options,
      {
        id: scope.freezeId,
        sourceNamespace: scope.sourceNamespace,
        ownerContext: scope.ownerContext,
      },
    )

    if (generation instanceof Error) {
      return generation
    }

    try {
      const statements = [
        ...generation.assertions,
        toD1Statement(this.c.env.DB, chainSql(scope)),
        ...generation.assertions,
      ]

      const results = await this.c.env.DB.batch<{
        snapshot_json: string
        digest: string
        page_count: number
        record_count: number
      }>(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("coverage chain lookup failed")
      }

      const row = results[generation.assertions.length]?.results[0]

      if (row === undefined) {
        return new Error("record kind coverage is incomplete")
      }

      const terminal = await RecordCoveragePageEntity.restore(
        JSON.parse(row.snapshot_json),
        row.digest,
      )

      if (terminal instanceof Error) {
        return terminal
      }

      if (!Number.isSafeInteger(row.page_count) || !Number.isSafeInteger(row.record_count)) {
        return new Error("coverage count exceeds supported range")
      }

      const assertions = [
        ...generation.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${chainSql(scope)}) verified WHERE snapshot_json IS ${row.snapshot_json} AND digest IS ${row.digest}
          AND page_count=${row.page_count} AND record_count=${row.record_count}
        ) THEN 1 ELSE json_extract('{}','record_kind_coverage_changed') END`,
        ),
      ]

      return Object.freeze({
        summary: Object.freeze({
          ...scope,
          terminalPageId: terminal.id,
          terminalDigest: terminal.digest,
          pageCount: row.page_count,
          recordCount: row.record_count,
        }),
        assertions: Object.freeze(assertions),
      })
    } catch (cause) {
      return new Error("coverage chain verification failed", { cause })
    }
  }
}
