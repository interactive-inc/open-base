import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { journalPeriodRevisions as periods } from "@open-base/core/database/schema/accounting/journal/journals"
import {
  journalPeriodApprovalPayload,
  journalPeriodSnapshotSchema,
  type JournalPeriodEntity,
  type JournalPeriodSnapshot,
} from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: periods, target: "journal_period" }
const parse = (row: { snapshot_json: string }) =>
  journalPeriodSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class JournalPeriodRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は期間の識別（`month:2027-04` など）に一致させる。申請中の版には申請の本文を付ける。 */
  async list(query: CatalogQuery) {
    const rows = await readCatalogRevisions<JournalPeriodSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.period_key')=${search}`,
      },
      query,
    )
    return rows.map((row) => {
      const {
        record_id: _id,
        revision,
        actor_account_id: _actor,
        recorded_at: _time,
        request_id: _request,
        ...snapshot
      } = row
      const parsed = journalPeriodSnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })
      return { ...row, approval_payload: journalPeriodApprovalPayload(parsed) }
    })
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, periods, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  /** 範囲が重なる期間の最新の版。締めの照合に使い、利用者には返さない。 */
  async findOverlapping(startsOn: string, endsOn: string): Promise<JournalPeriodSnapshot[]> {
    const latest = alias(periods, "latest")
    const statement = toD1Statement(
      this.c.db,
      new QueryBuilder()
        .select({ snapshot_json: periods.snapshotJson })
        .from(periods)
        .where(
          and(
            sql`json_extract(${periods.snapshotJson}, '$.starts_on') <= ${endsOn}`,
            sql`json_extract(${periods.snapshotJson}, '$.ends_on') >= ${startsOn}`,
            eq(
              periods.revision,
              new QueryBuilder()
                .select({ revision: sql<number>`max(${latest.revision})` })
                .from(latest)
                .where(eq(latest.recordId, periods.recordId)),
            ),
          ),
        ),
    )
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    if (!result) throw new Error("journal_period_read_unavailable")
    return result.results.map(parse)
  }

  save(period: JournalPeriodEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: period.snapshot, key, references })
  }
}
