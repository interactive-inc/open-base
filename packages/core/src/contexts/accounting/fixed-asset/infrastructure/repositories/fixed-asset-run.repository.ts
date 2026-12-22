import { ApplicationError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { fixedAssetRunRevisions as runs } from "@open-base/core/database/schema/accounting/fixed-asset/fixed-assets"
import {
  fixedAssetRunSnapshotSchema,
  type FixedAssetRunEntity,
  type FixedAssetRunSnapshot,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import { SmallAssetCapAdapter } from "@open-base/core/accounting/fixed-asset/infrastructure/adapters/small-asset-cap.adapter"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import type { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: runs, target: "fixed_asset_run" }
const parse = (row: { snapshot_json: string }) =>
  fixedAssetRunSnapshotSchema.parse(JSON.parse(row.snapshot_json))

type FixedAssetRunQuery = CatalogQuery &
  Readonly<{
    through_month?: string
    /** 事業年度の初日で絞る。 */
    fiscal_year_starts_on?: string
  }>

export class FixedAssetRunRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は理由に一致させる。 */
  list(query: FixedAssetRunQuery) {
    const conditions: SQL[] = []

    if (query.through_month !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.through_month') = ${query.through_month}`,
      )
    }

    if (query.fiscal_year_starts_on !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.fiscal_year.starts_on') = ${query.fiscal_year_starts_on}`,
      )
    }

    return this.c.var.revisions.read<FixedAssetRunSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(runs, {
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

  /**
   * 記録を足す。`journal` は同じバッチで作る仕訳の下書き。仕訳の期間を締めていないことと、特例の資産の事業年度の
   * 上限は、保存の時の状態で確かめる。
   */
  async save(
    run: FixedAssetRunEntity,
    key: string,
    journal: ReturnType<FixedAssetJournal["entry"]> | null,
  ) {
    const prepared = journal ? await new JournalDrafts(this.c).prepare(journal, key) : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    const closure = await new ReadJournalDateClosure(this.c).execute({ date: run.entryDate })

    const cap =
      run.smeCapYen !== null && run.smeAddingYen > 0
        ? [
            new SmallAssetCapAdapter(this.c).requireWithin({
              fiscalYearStartsOn: run.fiscalYear.starts_on,
              addingYen: run.smeAddingYen,
              capYen: run.smeCapYen,
            }),
          ]
        : []

    return this.c.var.revisions.save(storage, {
      command: run.toSnapshot(),
      key,
      references: [closure.guard, ...cap, ...(prepared?.statements ?? [])],
    })
  }
}
