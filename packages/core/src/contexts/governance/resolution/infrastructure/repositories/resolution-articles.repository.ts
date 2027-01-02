import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionArticleRevisions as articles } from "@open-base/core/database/schema/governance/resolution"
import { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import { ResolutionArticlesValue } from "@open-base/core/governance/resolution/domain/values/resolution-articles.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: articles, target: "resolution_articles" }

/** 保存した定款の定めの版のJSONの形。識別子は会社に一つの記録のもの。 */
const rowSchema = z.strictObject({
  expected_revision: z.number(),
  board_written_resolution: z.boolean(),
  effective_on: z.string(),
  article_reference: z.string(),
  document: z.strictObject({ attachment_id: z.string(), sha256: z.string() }).nullable(),
  reason: z.string(),
  id: z.literal(ResolutionArticlesValue.RESOLUTION_ARTICLES_ID),
})

export class ResolutionArticlesRepository {
  constructor(private readonly c: Context) {}

  /** 定款の定めのすべての版を、記録した人と時刻とともに新しい順に返す。読んだ版を監査に残す。 */
  history() {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return (result?.results ?? []).map((row) => this.parse(row))
  }

  async load(key: string) {
    const loaded = await this.c.var.revisions.load(articles, {
      id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  /** 版を足し、前の版に無い定款の写しを、記録する本人の添付として確かめて同じバッチで紐付ける。 */
  async save(record: ResolutionArticlesEntity, key: string) {
    const previous = await this.c.var.revisions.snapshot(
      articles,
      {
        id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID,
        revision: record.version.expected_revision,
      },
      (stored) => this.restore(stored),
    )

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [record.version.document],
      kept: [previous?.version.document],
    })

    if (references instanceof ApplicationError) {
      return references
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(record), key, references })
  }

  private toRow(record: ResolutionArticlesEntity): z.infer<typeof rowSchema> {
    return {
      expected_revision: record.version.expected_revision,
      board_written_resolution: record.version.board_written_resolution,
      effective_on: record.version.effective_on,
      article_reference: record.version.article_reference,
      document: record.version.document,
      reason: record.version.reason,
      id: ResolutionArticlesValue.RESOLUTION_ARTICLES_ID,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    return new ResolutionArticlesEntity({
      version: new ResolutionArticlesValue(omitKeys(row, ["id"])),
    })
  }
}
