import { readCatalogSnapshot } from "@/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions } from "@/database/schema/catalog/offering/offerings"
import {
  offeringCommandSchema,
  type OfferingCommand,
} from "@/contexts/catalog/offering/domain/offering-command"
import type { OfferingEntity } from "@/contexts/catalog/offering/domain/entities/offering.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: offeringCatalogRevisions, target: "offering" }
export class OfferingRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  list(query: CatalogQuery) {
    return readCatalogRevisions<OfferingCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json, '$.code')), lower(${search})) > 0`,
      },
      query,
    )
  }

  load(id: string, revision: number) {
    return readCatalogSnapshot(this.c, offeringCatalogRevisions, { id, revision }, (value) =>
      offeringCommandSchema.parse(value),
    )
  }
  save(entity: OfferingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
