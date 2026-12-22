import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { journalPeriodRevisions as periods } from "@open-base/core/database/schema/accounting/journal/journals"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  date: string
}>

export class ReadJournalDateClosure {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 日付を含み、最新の版で締めてある月と年度の期間。 */
  private closedOn(date: string) {
    return sql`SELECT json_extract(p.snapshot_json, '$.period_key') AS period_key FROM ${periods} p
    WHERE json_extract(p.snapshot_json, '$.starts_on') <= ${date}
      AND json_extract(p.snapshot_json, '$.ends_on') >= ${date}
      AND p.revision = (SELECT max(head.revision) FROM ${periods} head WHERE head.record_id = p.record_id)
      AND json_extract(p.snapshot_json, '$.status') = 'closed'`
  }
  /**
   * 日付を含む月か年度を締めてあるかを読む。他のcontextが仕訳の下書きを起こす前に、締めた期間の日付を拒むために使う。
   * 返す文は、保存の時までにその日付を含む期間が締められたら同じバッチ全体を取り消すので、記録の保存に並べると
   * 締めと競合した記録が残らない。
   */
  async execute(props: Props) {
    const day = z.iso.date().parse(props.date)

    const result = (
      await this.c.env.DB.batch<{ period_key: string }>([
        toD1Statement(this.c.env.DB, this.closedOn(day)),
      ])
    )[0]

    return {
      closed_periods: (result?.results ?? []).map((row) => z.string().parse(row.period_key)),
      guard: batchGuard(this.c.env.DB, sql`NOT EXISTS (${this.closedOn(day)})`),
    }
  }
}
