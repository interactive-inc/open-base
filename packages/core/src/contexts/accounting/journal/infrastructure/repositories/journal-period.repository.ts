import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/utils"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { journalPeriodRevisions as periods } from "@open-base/core/database/schema/accounting/journal/journals"
import {
  journalPeriodApprovalPayload,
  journalPeriodSnapshotSchema,
  type JournalPeriodEntity,
  type JournalPeriodSnapshot,
} from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: periods, target: "journal_period" }
const parse = (row: { snapshot_json: string }) =>
  journalPeriodSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class JournalPeriodRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は期間の識別（`month:2027-04` など）に一致させる。申請中の版には申請の本文を付ける。 */
  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<JournalPeriodSnapshot>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.period_key')=${search}`,
      },
      query,
    )
    return rows.map((row) => {
      const revision = row.revision
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])
      const parsed = journalPeriodSnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })
      return { ...row, approval_payload: journalPeriodApprovalPayload(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(periods, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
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
      this.c.env.DB,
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
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    if (!result) throw new Error("journal_period_read_unavailable")
    return result.results.map(parse)
  }

  save(period: JournalPeriodEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: period.toSnapshot(),
      key,
      references,
    })
  }
}
