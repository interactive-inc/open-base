import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inventoryLocationRevisions as locations } from "@open-base/core/database/schema/inventory/inventory"
import { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"
import { InventoryLocationEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-location.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した置き場の版。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  code: z.string().nullable(),
  status: z.enum(["active", "closed"]),
  effective_on: z.string(),
  reason: z.string().optional(),
})

const storage = { table: locations, target: "inventory_location" }

/** 一度に読む版の数。 */
const PAGE = 500

export class InventoryLocationRepository {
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
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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
  async readVersions(ids: readonly string[]): Promise<InventoryLocationEntity[]> {
    if (ids.length === 0) {
      return []
    }

    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const scope = sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
    const rows: InventoryLocationEntity[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<z.infer<typeof rowSchema>>(
          { ...storage, predicate: () => sql`0`, scope },
          { offset, limit: PAGE, history: true },
        )

      rows.push(
        ...page.map((row) => this.toEntity({ ...row, expected_revision: row.revision - 1 })),
      )

      if (page.length < PAGE) {
        return rows
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(locations, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 置き場の版を足す。`entryCount` は確かめた時に読んだ増減の数で、閉鎖する版は保存の時にも変わっていないことを同じバッチで確かめる。 */
  save(location: InventoryLocationEntity, key: string, entryCount: number) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(location),
      key,
      references:
        location.version.status === "closed"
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

  private toRow(location: InventoryLocationEntity): z.infer<typeof rowSchema> {
    return {
      id: location.id,
      expected_revision: location.version.expected_revision,
      name: location.version.name,
      code: location.version.code,
      status: location.version.status,
      effective_on: location.version.effective_on,
      reason: location.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new InventoryLocationEntity({
      version: new InventoryLocationChangeValue({
        id: row.id,
        expected_revision: row.expected_revision,
        name: row.name,
        code: row.code,
        status: row.status,
        effective_on: row.effective_on,
        reason: row.reason,
      }),
    })
  }
}
