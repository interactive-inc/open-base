import {
  quotationCommandSchema,
  type QuotationCommand,
} from "@/contexts/commerce/quotation/domain/quotation-command"
import { QuotationEntity } from "@/contexts/commerce/quotation/domain/entities/quotation.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "quotation_catalog_revisions", target: "quotation" }
export class QuotationRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  async list(query: CatalogQuery) {
    const rows = await readCatalogRevisions<QuotationCommand>(
      this.c,
      { ...storage, predicate: "json_extract(snapshot_json,'$.opportunity_id')=?2" },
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
  async load(id: string, revision: number) {
    if (revision === 0) return null
    const statement = this.c.db
      .prepare(
        "SELECT snapshot_json FROM quotation_catalog_revisions WHERE record_id=? AND revision=?",
      )
      .bind(id, revision)
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    const row = result?.results[0]
    return row ? quotationCommandSchema.parse(JSON.parse(row.snapshot_json)) : null
  }
  save(entity: QuotationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
