import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/utils"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/commerce/purchase/purchases"
import {
  purchaseApprovalPayload,
  purchaseCommandOf,
  purchaseSnapshotSchema,
  type PurchaseEntity,
  type PurchaseSnapshot,
} from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: purchaseCatalogRevisions, target: "purchase" }
const parse = (row: { snapshot_json: string }) =>
  purchaseSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class PurchaseRepository {
  static revisionOf(entity: PurchaseEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      purpose: entity.purpose,
      counterparty_id: entity.counterpartyId,
      counterparty_revision: entity.counterpartyRevision,
      counterparty_name: entity.counterpartyName,
      contract: entity.contract,
      kind: entity.kind,
      currency: entity.currency,
      lines: entity.lines,
      total_minor: entity.totalMinor,
      scale: entity.scale,
      notice: entity.notice,
      receipts: entity.receipts,
      inspections: entity.inspections,
      nonconformities: entity.nonconformities,
      negotiations: entity.negotiations,
      payment: entity.payment,
      status: entity.status,
      change: entity.change,
      reason: entity.reason,
      requested_by: entity.requestedBy,
      approval: entity.approval,
      rule: entity.rule,
      payment_limit_on: entity.paymentLimitOn,
      payment_deadline_on: entity.paymentDeadlineOn,
      notice_digest: entity.noticeDigest,
    }
  }

  constructor(private readonly c: Context) {}

  /**
   * `due_by` を指定すると、支払いを記録していない発注のうち、支払期日かその上限がその日までの
   * 最新版だけを返す。依頼中の版には申請の本文にする `approval_payload` を付ける。
   */
  async list(query: CatalogQuery & { due_by?: string }) {
    const rows = await this.c.var.revisions.read<PurchaseSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.counterparty_id')=${search}`,
        scope:
          query.due_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.payment_deadline_on')<=${query.due_by}`,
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
      const command = purchaseCommandOf(
        purchaseSnapshotSchema.parse({ ...snapshot, expected_revision: revision - 1 }),
      )
      return { ...row, approval_payload: purchaseApprovalPayload(command) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(purchaseCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  save(purchase: PurchaseEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: PurchaseRepository.revisionOf(purchase),
      key,
      references,
    })
  }
}
