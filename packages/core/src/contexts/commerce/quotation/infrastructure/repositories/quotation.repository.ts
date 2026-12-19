import { readCatalogSnapshot } from "@open-base/core/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation/quotations"
import {
  quotationCommandSchema,
  type QuotationCommand,
} from "@open-base/core/commerce/quotation/domain/quotation-command"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: quotationCatalogRevisions, target: "quotation" }
export class QuotationRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  async list(query: CatalogQuery) {
    const rows = await readCatalogRevisions<QuotationCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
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
      const command = quotationCommandSchema.parse({ ...snapshot, expected_revision: revision - 1 })
      return { ...row, approval_payload: QuotationEntity.approvalPayload(command) }
    })
  }
  load(id: string, revision: number) {
    return readCatalogSnapshot(this.c, quotationCatalogRevisions, { id, revision }, (value) =>
      quotationCommandSchema.parse(value),
    )
  }
  save(entity: QuotationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
