import { offeringChange } from "@open-base/core/catalog/offering/lib/offering-constraints"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions } from "@open-base/core/database/schema/catalog/offering/offerings"
import type { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: offeringCatalogRevisions, target: "offering" }
export class OfferingRepository {
  static revisionOf(entity: OfferingEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      code: entity.code,
      type: entity.type,
      status: entity.status,
      ...(entity.availableFrom === undefined ? {} : { available_from: entity.availableFrom }),
      ...(entity.availableThrough === undefined
        ? {}
        : { available_through: entity.availableThrough }),
      ...(entity.plans === undefined ? {} : { plans: entity.plans }),
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<ReturnType<typeof OfferingRepository.revisionOf>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json, '$.code')), lower(${search})) > 0`,
      },
      query,
    )
  }

  load(id: string, revision: number) {
    return this.c.var.revisions.snapshot(offeringCatalogRevisions, { id, revision }, (value) =>
      offeringChange.parse(value),
    )
  }
  save(entity: OfferingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: OfferingRepository.revisionOf(entity),
      key,
      references,
    })
  }
  /**
   * 商品・サービスを全ての版ごと消し、消したことを同じバッチで監査に残す。在庫、見積、受注、案件からの参照は
   * `references` で、削除と同じバッチで確かめる。
   */
  delete(command: RevisionToDelete, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references,
    })
  }
}
