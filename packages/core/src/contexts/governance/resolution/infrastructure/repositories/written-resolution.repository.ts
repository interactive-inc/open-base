import { desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionWrittenRevisions as proposals } from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  storedWrittenResolutionSchema,
  type MeetingBody,
  type StoredWrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type {
  WrittenResolutionEntity,
  WrittenResolutionVersion,
} from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: proposals, target: "resolution_written" }
const parse = (row: { snapshot_json: string }) =>
  storedWrittenResolutionSchema.parse(JSON.parse(row.snapshot_json))

export class WrittenResolutionRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 提案の最新の版か、一つの提案のすべての版を返す。会議体で絞る。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      body?: MeetingBody
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { body, ...page } = query
    const filters: SQL[] =
      body === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.body') = ${body}`]
    return readCatalogRevisions<StoredWrittenResolutionCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  /** 提案の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(id: string): Promise<WrittenResolutionVersion | null> {
    const [result] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({ revision: proposals.revision, snapshot_json: proposals.snapshotJson })
          .from(proposals)
          .where(eq(proposals.recordId, id))
          .orderBy(desc(proposals.revision))
          .limit(1),
      ),
      ...this.c.guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, proposals, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? { revision: current.revision, snapshot: parse(current) } : null,
    }
  }

  save(proposal: WrittenResolutionEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: proposal.snapshot, key, references })
  }
}
