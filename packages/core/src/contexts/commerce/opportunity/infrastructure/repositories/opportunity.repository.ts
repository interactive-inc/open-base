import { readCatalogSnapshot } from "@open-base/core/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import {
  opportunityCommandSchema,
  type OpportunityCommand,
} from "@open-base/core/commerce/opportunity/domain/opportunity-command"
import type { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: opportunityCatalogRevisions, target: "opportunity" }
export class OpportunityRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<OpportunityCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.customer_id')=${search}`,
      },
      query,
    )
  }
  load(id: string, revision: number) {
    return readCatalogSnapshot(this.c, opportunityCatalogRevisions, { id, revision }, (value) =>
      opportunityCommandSchema.parse(value),
    )
  }
  save(entity: OpportunityEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }

  /** 商談を全ての版ごと消し、消したことを同じバッチで監査に残す。他の業務からの参照は `references` で確かめる。 */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.c, storage, { ...command, references })
  }
}
