import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { ReadOpportunityAggregate } from "@open-base/core/commerce/opportunity/interface/queries/read-opportunity-aggregate"
import { opportunityReportRevisions } from "@open-base/core/database/schema/commerce/opportunity"
import { sql } from "drizzle-orm"

type Report = Readonly<{
  id: string
  expected_revision: number
  name: string
  description: string
  dashboard: string | null
  position: number
  archived: boolean
  conditions: Parameters<ReadOpportunityAggregate["execute"]>[0][number]
}>

const storage = { table: opportunityReportRevisions, target: null }

/** 版を含めて本人だけが読める。条件と表示順を一緒に保存し、結果は残さない。 */
export class OpportunityReportRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  list(query: CatalogQuery & { dashboard?: string | undefined; revision?: number | undefined }) {
    return this.c.var.revisions.read<Report>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json,'$.description')),lower(${search}))>0`,
        scope: sql`current.actor_account_id=${this.c.var.revisions.access.accountId}
      ${query.revision ? sql`AND current.revision=${query.revision}` : sql.empty()}
      ${query.id ? sql.empty() : sql`AND json_extract(current.snapshot_json,'$.archived')=0`}
      ${query.dashboard ? sql`AND json_extract(current.snapshot_json,'$.dashboard')=${query.dashboard}` : sql.empty()}`,
        order: sql`json_extract(current.snapshot_json,'$.position')`,
      },
      query,
    )
  }
  save(command: Report, key: string) {
    return this.c.var.revisions.save(storage, { command, key })
  }
}
