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

const storage = { table: opportunityCatalogRevisions, target: "opportunity" }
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
  load(id: string, revision: number) {
    return this.c.var.revisions.snapshot(opportunityCatalogRevisions, { id, revision }, (value) =>
      OpportunityChangeValue.schema.parse(value),
    )
  }
  save(entity: OpportunityEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: OpportunityRepository.revisionOf(entity),
      key,
      references,
    })
  }

  /** 商談を全ての版ごと消し、消したことを同じバッチで監査に残す。他の業務からの参照は `references` で確かめる。 */
  delete(command: RevisionToDelete, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references,
    })
  }
}
