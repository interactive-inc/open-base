import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { shareholderRevisions as shareholders } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 一度に読む記載の上限。 */
export const MAX_SHAREHOLDER_REFERENCES = 1000

/**
 * 株主名簿の記載ごとに、ある日に有効な版の番号を読む。有効日がその日以前の版のうち最後の版で、その日に記載が無ければ
 * 返さない。他の業務が株主を指すときに、その日の版を固定するための公開の読み取りで、氏名と住所は返さない。識別子の一覧は
 * 一つのJSONの値で渡す。
 */
export class ReadShareholderRevisionsOn {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(ids: ReadonlyArray<string>, on: string) {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return new Map<string, number>()
    if (unique.length > MAX_SHAREHOLDER_REFERENCES) throw new Error("too many shareholders")
    const result = (
      await this.c.env.DB.batch<{ record_id: string; revision: number }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({
              record_id: shareholders.recordId,
              revision: sql<number>`max(${shareholders.revision})`.as("revision"),
            })
            .from(shareholders)
            .where(
              and(
                sql`${shareholders.recordId} IN (SELECT value FROM json_each(${JSON.stringify(unique)}))`,
                sql`json_extract(${shareholders.snapshotJson}, '$.effective_on') <= ${on}`,
              ),
            )
            .groupBy(shareholders.recordId),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return new Map((result?.results ?? []).map((row) => [row.record_id, row.revision]))
  }
}

/**
 * 固定した記載の版が、保存の時にもその日に有効な最後の版であることを、参照を残す保存と同じバッチで確かめる文。読んだ後に
 * 同じ日に有効な版が足されていれば、バッチ全体を取り消す。
 */
export class RequireShareholderRevisionsOn {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(
    entries: ReadonlyArray<Readonly<{ shareholder_id: string; revision: number }>>,
    on: string,
  ) {
    const latest = new QueryBuilder()
      .select({ revision: shareholders.revision })
      .from(shareholders)
      .where(
        and(
          eq(shareholders.recordId, sql`json_extract(entry.value, '$.shareholder_id')`),
          sql`json_extract(${shareholders.snapshotJson}, '$.effective_on') <= ${on}`,
        ),
      )
      .orderBy(desc(shareholders.revision))
      .limit(1)
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(entries)}) entry
      WHERE json_extract(entry.value, '$.revision') IS NOT (${latest}))`,
    )
  }
}
