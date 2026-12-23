import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionArticleRevisions as articles } from "@open-base/core/database/schema/governance/resolution"
import type { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: articles, target: "resolution_articles" }

/** 定款の定めの行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z.strictObject({
  expected_revision: resolutionFieldsRules.revision,
  board_written_resolution: z.boolean(),
  effective_on: resolutionFieldsRules.date,
  article_reference: resolutionFieldsRules.text(300),
  document: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
  reason: resolutionFieldsRules.text(1000),
  id: z.literal(ResolutionArticlesValue.RESOLUTION_ARTICLES_ID),
})

type ResolutionArticlesRecord = Readonly<z.infer<typeof recordSchema>>

/** 保存した版から、会社に一つの記録の識別子を除く。 */
const parse = (row: { snapshot_json: string }) =>
  omitKeys(recordSchema.parse(JSON.parse(row.snapshot_json)), ["id"])

export class ResolutionArticlesRepository {
  constructor(private readonly c: Context) {}

  /** 定款の定めのすべての版を、記録した人と時刻とともに新しい順に返す。読んだ版を監査に残す。 */
  history() {
    return this.c.var.revisions.read<ResolutionArticlesRecord>(
      { ...storage, predicate: () => sql`0` },
      { id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID, history: true, offset: 0, limit: 100 },
    )
  }

  /** 定款の定めのすべての版を版の昇順に読む。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readAll() {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: articles.revision, snapshot_json: articles.snapshotJson })
            .from(articles)
            .where(eq(articles.recordId, ResolutionArticlesValue.RESOLUTION_ARTICLES_ID))
            .orderBy(asc(articles.revision)),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => ({ revision: row.revision, ...parse(row) }))
  }

  async load(key: string) {
    const loaded = await this.c.var.revisions.load(articles, {
      id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(record: ResolutionArticlesEntity, key: string) {
    const command = {
      expected_revision: record.baseRevision,
      board_written_resolution: record.boardWrittenResolution,
      effective_on: record.effectiveOn,
      article_reference: record.articleReference,
      document: record.document,
      reason: record.reason,
      id: record.id,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
