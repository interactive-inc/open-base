import {
  offeringCommandSchema,
  type OfferingCommand,
} from "@/contexts/catalog/offerings/domain/offering-command"
import type { OfferingEntity } from "@/contexts/catalog/offerings/domain/entities/offering.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "offering_catalog_revisions", target: "offering" }
export class OfferingRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  list(query: CatalogQuery) {
    const table = "offering_catalog_revisions"
    const predicate = `instr(lower(json_extract(snapshot_json, '$.code')), lower(?2)) > 0`
    return readCatalogRevisions<OfferingCommand>(
      this.c,
      { target: "offering", table, predicate },
      query,
    )
  }

  async load(id: string, revision: number) {
    if (revision === 0) return null
    const statement = this.c.db
      .prepare(
        "SELECT snapshot_json FROM offering_catalog_revisions WHERE record_id=? AND revision=?",
      )
      .bind(id, revision)
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    const row = result?.results[0]
    return row ? offeringCommandSchema.parse(JSON.parse(row.snapshot_json)) : null
  }
  save(entity: OfferingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: entity.command, key, references })
  }
}
