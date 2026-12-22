import { offeringChange } from "@open-base/core/catalog/offering/lib/offering-constraints"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions } from "@open-base/core/database/schema/catalog/offering/offerings"
import type { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: offeringCatalogRevisions, target: null }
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

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(offeringCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? offeringChange.parse(JSON.parse(replay.snapshot_json)) : null,
      latest: current ? offeringChange.parse(JSON.parse(current.snapshot_json)) : null,
    }
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(offering: OfferingEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: OfferingRepository.revisionOf(offering),
      key,
    })
  }

  /** 商品・サービスを全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
