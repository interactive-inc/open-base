import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import {
  type OpportunityCommand,
  OpportunityChangeValue,
} from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"
import type { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: opportunityCatalogRevisions, target: null }
export class OpportunityRepository {
  static revisionOf(entity: OpportunityEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      customer_id: entity.customerId,
      stage: entity.stage,
      expected_close_on: entity.expectedCloseOn,
      amount_yen: entity.amountYen,
      ...(entity.lossReason === undefined ? {} : { loss_reason: entity.lossReason }),
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<OpportunityCommand>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.customer_id')=${search}`,
      },
      query,
    )
  }
  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(opportunityCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(opportunity: OpportunityEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: OpportunityRepository.revisionOf(opportunity),
      key,
    })
  }

  /** 商談を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private restore(json: string): OpportunityCommand {
    return OpportunityChangeValue.schema.parse(JSON.parse(json))
  }
}
