import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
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
  load(id: string, revision: number) {
    return this.c.var.revisions.snapshot(quotationCatalogRevisions, { id, revision }, (value) =>
      QuotationChangeValue.schema.parse(value),
    )
  }
  save(entity: QuotationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: QuotationRepository.revisionOf(entity),
      key,
      references,
    })
  }
}
