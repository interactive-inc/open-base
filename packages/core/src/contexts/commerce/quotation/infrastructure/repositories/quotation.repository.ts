import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation/quotations"
import {
  type QuotationCommand,
  QuotationChangeValue,
} from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: quotationCatalogRevisions, target: "quotation" }
export class QuotationRepository {
  static revisionOf(entity: QuotationEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      opportunity_id: entity.opportunityId,
      customer_id: entity.customerId,
      customer_revision: entity.customerRevision,
      customer_name: entity.customerName,
      currency: entity.currency,
      valid_through: entity.validThrough,
      lines: entity.lines,
      total_minor: entity.totalMinor,
      terms: entity.terms,
      status: entity.status,
      reason: entity.reason,
    }
  }

  constructor(private readonly c: Context) {}
  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<QuotationCommand>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
      },
      query,
    )

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const command = QuotationChangeValue.schema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      return { ...row, approval_payload: QuotationEntity.approvalPayload(command) }
    })
  }
  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(quotationCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  save(quotation: QuotationEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: QuotationRepository.revisionOf(quotation),
      key,
    })
  }

  private restore(json: string): QuotationCommand {
    return QuotationChangeValue.schema.parse(JSON.parse(json))
  }
}
