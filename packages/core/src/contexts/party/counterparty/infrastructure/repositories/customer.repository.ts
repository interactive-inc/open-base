import { readCatalogSnapshot } from "@/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions } from "@/database/schema/party/counterparty/counterparties"
import {
  customerCommandSchema,
  type CustomerCommand,
} from "@/contexts/party/counterparty/domain/customer-command"
import type { CustomerEntity } from "@/contexts/party/counterparty/domain/entities/customer.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: counterpartyCatalogRevisions, target: "customer" }
export class CustomerRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  list(query: CatalogQuery) {
    return readCatalogRevisions<CustomerCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`EXISTS (SELECT 1 FROM json_each(snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0)`,
      },
      query,
    )
  }

  load(id: string, revision: number) {
    return readCatalogSnapshot(this.c, counterpartyCatalogRevisions, { id, revision }, (value) =>
      customerCommandSchema.parse(value),
    )
  }
  save(entity: CustomerEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
