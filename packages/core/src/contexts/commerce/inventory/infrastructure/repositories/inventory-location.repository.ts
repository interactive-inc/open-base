import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inventoryLocationRevisions as locations } from "@open-base/core/database/schema/commerce/inventory"
import type { InventoryLocationEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-location.entity"
import {
  type StoredInventoryLocation,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した置き場の版。 */
const snapshotSchema = z.strictObject({
  id: inventoryFieldsRules.id,
  expected_revision: inventoryFieldsRules.revision,
  name: inventoryFieldsRules.text(200),
  code: inventoryFieldsRules.text(50).nullable(),
  status: z.enum(["active", "closed"]),
  effective_on: inventoryFieldsRules.date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: inventoryFieldsRules.text(1000).optional(),
})

type LocationSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: locations, target: "inventory_location" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class InventoryLocationRepository {
  static revisionOf(entity: InventoryLocationEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      code: entity.code,
      status: entity.status,
      effective_on: entity.effectiveOn,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

  /** 置き場の最新の版か、一つの置き場のすべての版を返す。名前と符号で探せる。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      search?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    return this.c.var.revisions.read<LocationSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.code'), '')), lower(${search})) > 0`,
      },
      query,
    )
  }

  /**
   * 指した置き場のすべての版を、置き場ごとに版の昇順で読む。入出庫と棚卸を確かめるための読み取りで、監査に残すのは
   * 返す記録を決めた呼び出し側。
   */
  async readVersions(ids: readonly string[]): Promise<Map<string, StoredInventoryLocation[]>> {
    if (ids.length === 0) {
      return new Map()
    }

    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const scope = sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
    const rows: StoredInventoryLocation[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<LocationSnapshot>(
          { ...storage, predicate: () => sql`0`, scope },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return inventoryLedgerRules.groupVersions(rows)
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(locations, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 置き場の版を足す。`entryCount` は確かめた時に読んだ増減の数で、閉鎖する版は保存の時にも変わっていないことを同じバッチで確かめる。 */
  save(location: InventoryLocationEntity, key: string, entryCount: number) {
    return this.c.var.revisions.save(storage, {
      command: InventoryLocationRepository.revisionOf(location),
      key,
      references:
        location.status === "closed"
          ? [
              new InventoryEntryAdapter(this.c).requireCount(
                { location_id: location.id },
                entryCount,
              ),
            ]
          : [],
    })
  }

  /**
   * 置き場を全ての版ごと消し、消したことを同じバッチで監査に残す。入出庫の増減の行か棚卸が指す置き場は、triggerが削除を
   * 拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
