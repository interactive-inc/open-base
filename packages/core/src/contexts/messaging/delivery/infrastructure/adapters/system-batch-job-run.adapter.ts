import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type Started = Readonly<{
  id: string
  /** 前に終わった実行。期限切れで閉じた実行は結果を持たないので含めない。 */
  previous: Readonly<{ status: "completed" | "failed"; message: string }> | null
}>

/** 終わらないまま期限を過ぎた実行に残す結果。 */
const EXPIRED = JSON.stringify({ failure: "lease_expired" })

/** 定期の処理の実行を、名前ごとに一つずつ記録する。 */
export class SystemBatchJobRunAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 期限を過ぎた実行を失敗として閉じてから始める。同じ名前の実行がまだ動いていれば null。 */
  async start(
    props: Readonly<{ name: string; at: Date; leaseMilliseconds: number }>,
  ): Promise<Started | null> {
    const id = this.c.var.uuid()
    const at = props.at.getTime()

    const results = await this.c.env.DB.batch<Record<string, string>>([
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_batch_jobs SET status = 'failed', finished_at = ${at}, message = ${EXPIRED}
          WHERE name = ${props.name} AND status = 'running' AND started_at <= ${at - props.leaseMilliseconds}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_batch_jobs (id, name, status, started_at)
          SELECT ${id}, ${props.name}, 'running', ${at}
          WHERE NOT EXISTS (
            SELECT 1 FROM system_batch_jobs WHERE name = ${props.name} AND status = 'running'
          ) RETURNING id`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT status, message FROM system_batch_jobs
          WHERE name = ${props.name} AND status IN ('completed', 'failed') AND message <> ${EXPIRED}
          ORDER BY finished_at DESC, rowid DESC LIMIT 1`,
      ),
    ])

    const previous = results[2]?.results[0]

    return results[1]?.results.length !== 1
      ? null
      : {
          id,
          previous:
            previous?.message === undefined
              ? null
              : {
                  status: previous.status === "completed" ? "completed" : "failed",
                  message: previous.message,
                },
        }
  }

  /** 実行を閉じる文。別の実行が先に閉じていれば、並べたバッチごと止める。 */
  prepareFinish(
    props: Readonly<{ id: string; status: "completed" | "failed"; at: Date; message: string }>,
  ): ReadonlyArray<D1PreparedStatement> {
    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_batch_jobs
          SET status = ${props.status}, finished_at = ${props.at.getTime()}, message = ${props.message}
          WHERE id = ${props.id} AND status = 'running'`,
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]
  }
}
