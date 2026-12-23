import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity"
import type { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した商談の版。 */
const snapshotSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    customer_id: z.uuid().nullable(),
    stage: z.enum(["lead", "qualified", "negotiating", "lost", "cancelled"]),
    expected_close_on: z.iso.date().nullable(),
    amount_yen: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .default(null),
    loss_reason: z.string().trim().min(1).max(1000).optional(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(
    (item) => (item.stage === "lost") === (item.loss_reason !== undefined),
    "provide a loss reason only when lost",
  )
  .refine(
    (item) => item.customer_id !== null || !["qualified", "negotiating"].includes(item.stage),
    "a qualified opportunity requires a customer",
  )

type OpportunitySnapshot = z.infer<typeof snapshotSchema>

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
    return this.c.var.revisions.read<OpportunitySnapshot>(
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

  private restore(json: string): OpportunitySnapshot {
    return snapshotSchema.parse(JSON.parse(json))
  }
}
