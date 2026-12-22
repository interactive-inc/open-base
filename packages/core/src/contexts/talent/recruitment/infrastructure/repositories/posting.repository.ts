import type { Context } from "@open-base/core/lib/database/execution-context"
import { desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { recruitmentPostingRevisions as postings } from "@open-base/core/database/schema/talent/recruitment/recruitments"
import {
  postingSnapshotSchema,
  type PostingEntity,
  type PostingSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: postings, target: "recruitment_posting" }
const parse = (row: { snapshot_json: string }) =>
  postingSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 求人の版の保存先。求人は候補者の個人情報を持たないため、採用の参照権限があれば一覧できる。 */
export class PostingRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<PostingSnapshot>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.status')=${search}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(postings, {
      id,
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

  /** 最新の版と、指定した版を読む。応募の保存で選考に関わる人と示した条件を確かめる。 */
  async read(id: string, revision: number) {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: postings.revision, snapshot_json: postings.snapshotJson })
            .from(postings)
            .where(eq(postings.recordId, id))
            .orderBy(desc(postings.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    if (!row) {
      return null
    }

    const shown = await this.c.var.revisions.snapshot(postings, { id, revision }, (value) =>
      postingSnapshotSchema.parse(value),
    )

    return shown ? { latest: { snapshot: parse(row), revision: row.revision }, shown } : null
  }

  /** 保存と同じバッチで、求人の最新の版が読んだ時から変わっていないことを確かめる。 */
  requireLatest(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${postings.revision}) FROM ${postings} WHERE ${postings.recordId} = ${id}) = ${revision}`,
    )
  }

  save(posting: PostingEntity, key: string) {
    const command = {
      id: posting.id,
      expected_revision: posting.baseRevision,
      name: posting.name,
      conditions: posting.conditions,
      stages: posting.stages,
      selectors: posting.selectors,
      retention_days: posting.retentionDays,
      status: posting.status,
      change: posting.change,
      reason: posting.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
