import { readCatalogSnapshot } from "@open-base/core/lib/d1/read-catalog-snapshot"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions } from "@open-base/core/database/schema/catalog/offering/offerings"
import {
  offeringCommandSchema,
  type OfferingCommand,
} from "@open-base/core/catalog/offering/domain/offering-command"
import type { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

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
  /**
   * 商品・サービスを全ての版ごと消し、消したことを同じバッチで監査に残す。在庫、見積、受注、案件からの参照は
   * `references` で、削除と同じバッチで確かめる。
   */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.c, storage, { ...command, references })
  }
}
