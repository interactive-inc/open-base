import {
  opportunityCommandSchema,
  type OpportunityCommand,
} from "@/contexts/commerce/opportunity/domain/opportunity-command"
import type { OpportunityEntity } from "@/contexts/commerce/opportunity/domain/entities/opportunity.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "opportunity_catalog_revisions", target: "opportunity" }
export class OpportunityRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<OpportunityCommand>(
      this.c,
      { ...storage, predicate: "json_extract(snapshot_json,'$.customer_id')=?2" },
      query,
    )
  }
  async load(id: string, revision: number) {
    if (revision === 0) return null
    const statement = this.c.db
      .prepare(
        "SELECT snapshot_json FROM opportunity_catalog_revisions WHERE record_id=? AND revision=?",
      )
      .bind(id, revision)
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    const row = result?.results[0]
    return row ? opportunityCommandSchema.parse(JSON.parse(row.snapshot_json)) : null
  }
  save(entity: OpportunityEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
