import { desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { recruitmentPostingRevisions as postings } from "@open-base/core/database/schema/talent/recruitment/recruitments"
import {
  postingSnapshotSchema,
  type PostingEntity,
  type PostingSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { readCatalogSnapshot } from "@open-base/core/lib/d1/read-catalog-snapshot"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: postings, target: "recruitment_posting" }
const parse = (row: { snapshot_json: string }) =>
  postingSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 求人の版の保存先。求人は候補者の個人情報を持たないため、採用の参照権限があれば一覧できる。 */
export class PostingRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  list(query: CatalogQuery) {
    return readCatalogRevisions<PostingSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.status')=${search}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, postings, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 最新の版と、指定した版を読む。応募の保存で選考に関わる人と示した条件を確かめる。 */
  async read(id: string, revision: number) {
    const [result] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({ revision: postings.revision, snapshot_json: postings.snapshotJson })
          .from(postings)
          .where(eq(postings.recordId, id))
          .orderBy(desc(postings.revision))
          .limit(1),
      ),
      ...this.c.guards,
    ])
    const row = result?.results[0]
    if (!row) return null
    const shown = await readCatalogSnapshot(this.c, postings, { id, revision }, (value) =>
      postingSnapshotSchema.parse(value),
    )
    return shown ? { latest: { snapshot: parse(row), revision: row.revision }, shown } : null
  }

  /** 保存と同じバッチで、求人の最新の版が読んだ時から変わっていないことを確かめる。 */
  requireLatest(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${postings.revision}) FROM ${postings} WHERE ${postings.recordId} = ${id}) = ${revision}`,
    )
  }

  save(posting: PostingEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: posting.snapshot, key })
  }
}
