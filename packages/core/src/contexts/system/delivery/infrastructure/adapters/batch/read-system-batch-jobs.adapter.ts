import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemBatchJobStatus } from "@open-base/core/system/delivery/lib/batch/system-batch-job-status"

export type SystemBatchJobView = Readonly<{
  id: string
  name: string
  status: SystemBatchJobStatus
  startedAt: Date | null
  finishedAt: Date | null
  message: string | null
}>

/** System batch jobを固定ページ境界で読む。 */
export class ReadSystemBatchJobsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async readSystemBatchJobs(
    input: Readonly<{ limit: number; offset: number }>,
  ): Promise<Readonly<{ jobs: ReadonlyArray<SystemBatchJobView>; total: number }> | Error> {
    if (
      !Number.isSafeInteger(input.limit) ||
      input.limit < 1 ||
      !Number.isSafeInteger(input.offset) ||
      input.offset < 0
    ) {
      return new Error("invalid System batch job page")
    }
    try {
      const results2 = await Promise.all([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT id, name, status, started_at, finished_at, message
         FROM system_batch_jobs
         ORDER BY rowid DESC
         LIMIT ${input.limit} OFFSET ${input.offset}`,
        ).all<{
          id: string
          name: string
          status: SystemBatchJobStatus
          started_at: number | null
          finished_at: number | null
          message: string | null
        }>(),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT count(*) AS total FROM system_batch_jobs`,
        ).first<number>("total"),
      ])
      const rows = results2[0]
      const total = results2[1]
      return {
        jobs: rows.results.map((row) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          startedAt: row.started_at === null ? null : new Date(row.started_at),
          finishedAt: row.finished_at === null ? null : new Date(row.finished_at),
          message: row.message,
        })),
        total: total ?? 0,
      }
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System batch jobs")
    }
  }
}
