import { asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionArticleRevisions as articles } from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  RESOLUTION_ARTICLES_ID,
  resolutionArticlesCommandSchema,
  type ResolutionArticlesCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { ResolutionArticlesEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-articles.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: articles, target: "resolution_articles" }
const storedSchema = resolutionArticlesCommandSchema.extend({
  id: z.literal(RESOLUTION_ARTICLES_ID),
})

/** 保存した版から、会社に一つの記録の識別子を除く。 */
const parse = (row: { snapshot_json: string }): ResolutionArticlesCommand => {
  const { id: _, ...command } = storedSchema.parse(JSON.parse(row.snapshot_json))
  return command
}

export class ResolutionArticlesRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 定款の定めのすべての版を、記録した人と時刻とともに新しい順に返す。読んだ版を監査に残す。 */
  history() {
    return readCatalogRevisions<ResolutionArticlesCommand & { id: string }>(
      this.c,
      { ...storage, predicate: () => sql`0` },
      { id: RESOLUTION_ARTICLES_ID, history: true, offset: 0, limit: 100 },
    )
  }

  /** 定款の定めのすべての版を版の昇順に読む。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readAll() {
    const [result] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({ revision: articles.revision, snapshot_json: articles.snapshotJson })
          .from(articles)
          .where(eq(articles.recordId, RESOLUTION_ARTICLES_ID))
          .orderBy(asc(articles.revision)),
      ),
      ...this.c.guards,
    ])
    return (result?.results ?? []).map((row) => ({ revision: row.revision, ...parse(row) }))
  }

  async load(key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, articles, {
      id: RESOLUTION_ARTICLES_ID,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(record: ResolutionArticlesEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: record.snapshot, key })
  }
}
