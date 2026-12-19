import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions } from "@open-base/core/database/schema/commerce/purchase/purchases"
import {
  purchaseApprovalPayload,
  purchaseCommandOf,
  purchaseSnapshotSchema,
  type PurchaseEntity,
  type PurchaseSnapshot,
} from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: purchaseCatalogRevisions, target: "purchase" }
const parse = (row: { snapshot_json: string }) =>
  purchaseSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class PurchaseRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * `due_by` を指定すると、支払いを記録していない発注のうち、支払期日かその上限がその日までの
   * 最新版だけを返す。依頼中の版には申請の本文にする `approval_payload` を付ける。
   */
  async list(query: CatalogQuery & { due_by?: string }) {
    const rows = await readCatalogRevisions<PurchaseSnapshot>(
      this.c,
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
      const {
        record_id: _id,
        revision,
        actor_account_id: _actor,
        recorded_at: _time,
        request_id: _request,
        ...snapshot
      } = row
      const command = purchaseCommandOf(
        purchaseSnapshotSchema.parse({ ...snapshot, expected_revision: revision - 1 }),
      )
      return { ...row, approval_payload: purchaseApprovalPayload(command) }
    })
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, purchaseCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  save(purchase: PurchaseEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: purchase.snapshot, key, references })
  }
}
