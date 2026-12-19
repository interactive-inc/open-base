import {
  customerCommandSchema,
  type CustomerCommand,
} from "@/contexts/party/counterparty/domain/customer-command"
import type { CustomerEntity } from "@/contexts/party/counterparty/domain/entities/customer.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "counterparty_catalog_revisions", target: "customer" }
export class CustomerRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  list(query: CatalogQuery) {
    const table = "counterparty_catalog_revisions"
    const predicate = `EXISTS (SELECT 1 FROM json_each(snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(?2)) > 0)`
    return readCatalogRevisions<CustomerCommand>(
      this.c,
      { target: "customer", table, predicate },
      query,
    )
  }

  async load(id: string, revision: number) {
    if (revision === 0) return null
    const statement = this.c.db
      .prepare(
        "SELECT snapshot_json FROM counterparty_catalog_revisions WHERE record_id=? AND revision=?",
      )
      .bind(id, revision)
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    const row = result?.results[0]
    return row ? customerCommandSchema.parse(JSON.parse(row.snapshot_json)) : null
  }
  save(entity: CustomerEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
