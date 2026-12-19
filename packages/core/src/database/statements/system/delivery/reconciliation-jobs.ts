import { sql, type SQL } from "drizzle-orm"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const reconciliationJobs = Object.freeze({
  finishReconciliation(
    input: Readonly<{ id: string; status: string; finishedAt: number; message: string }>,
  ): SQL {
    return sql`UPDATE system_batch_jobs SET status = ${input.status}, finished_at = ${input.finishedAt}, message = ${input.message}
           WHERE id = ${input.id} AND status = 'running'`
  },

  failReconciliation(
    input: Readonly<{ name: string; finishedAt: number; message: string; startedBefore: number }>,
  ): SQL {
    return sql`UPDATE system_batch_jobs SET status = 'failed', finished_at = ${input.finishedAt}, message = ${input.message}
         WHERE name = ${input.name} AND status = 'running' AND started_at <= ${input.startedBefore}`
  },

  startReconciliation(input: Readonly<{ id: string; name: string; startedAt: number }>): SQL {
    return sql`INSERT INTO system_batch_jobs (id, name, status, started_at)
         SELECT ${input.id}, ${input.name}, 'running', ${input.startedAt}
         WHERE NOT EXISTS (
           SELECT 1 FROM system_batch_jobs WHERE name = ${input.name} AND status = 'running'
         )`
  },
})
