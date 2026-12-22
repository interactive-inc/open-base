import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingFollowUpFailures as failures } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 誤った確認の番号を数える窓。 */
export const FOLLOW_UP_WINDOW_MILLISECONDS = 15 * 60 * 1000
/**
 * 窓の中で許す誤りの数。達すると窓が空くまで、正しい番号を含めてすべての確認を断る。番号は160ビットの乱数で
 * 総当たりは成り立たないので、上限は大量の試行を止めるためにあり、通報者を待たせないよう高めに置く。
 */
export const FOLLOW_UP_MAX_FAILURES = 100
/** 数え終えた試行を消すまでの時間。窓より長くは残さない。 */
const RETENTION_MILLISECONDS = FOLLOW_UP_WINDOW_MILLISECONDS

/**
 * 確認の番号の総当たりを抑える、配備全体で一つの数え方。試行の時刻だけを一行ずつ残し、IPアドレス、アカウント、
 * 通報、入力した番号は残さない。通報者を区別できないため、上限に達すると正しい番号の通報者も窓が空くまで待つ。
 */
export class WhistleblowingFollowUpLimitAdapter {
  constructor(private readonly c: Context) {}

  /** 窓の中の誤りが上限に達しているか。 */
  async isLimited(nowMs: number) {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT count(*) AS failures FROM ${failures}
        WHERE failed_at > ${nowMs - FOLLOW_UP_WINDOW_MILLISECONDS}`,
    ).first<{ failures: number }>()

    return (row?.failures ?? 0) >= FOLLOW_UP_MAX_FAILURES
  }

  /** 誤りを一件足し、古い試行を消す。足した後に上限に達したかを返す。 */
  async recordFailure(nowMs: number) {
    const counted = (
      await this.c.env.DB.batch<{ failures: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${failures} WHERE failed_at <= ${nowMs - RETENTION_MILLISECONDS}`,
        ),
        toD1Statement(this.c.env.DB, sql`INSERT INTO ${failures} (failed_at) VALUES (${nowMs})`),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT count(*) AS failures FROM ${failures}
          WHERE failed_at > ${nowMs - FOLLOW_UP_WINDOW_MILLISECONDS}`,
        ),
      ])
    )[2]

    return (counted?.results[0]?.failures ?? 0) >= FOLLOW_UP_MAX_FAILURES
  }
}
