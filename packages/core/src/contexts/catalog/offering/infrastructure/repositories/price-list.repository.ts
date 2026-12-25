import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { priceListRevisions as priceLists } from "@open-base/core/database/schema/catalog/offering"
import { PriceListEntity } from "@open-base/core/catalog/offering/domain/entities/price-list.entity"
import { PriceListChangeValue } from "@open-base/core/catalog/offering/domain/values/price-list-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  status: z.enum(["active", "inactive"]),
  reason: z.string().optional(),
})

const storage = { table: priceLists, target: null }

/** 価格表の版を保存する。 */
export class PriceListRepository {
  constructor(private readonly c: Context) {}

  /** 価格表の最新の版か、一つの価格表のすべての版を返す。名前で探せる。 */
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      { ...storage, predicate: () => sql`0` },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(priceLists, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  /** 渡した価格表が全て記録されているか。件数によらず一度に確かめる。 */
  areKnown(ids: readonly string[]): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${priceLists} WHERE ${priceLists.recordId} = wanted.value))`,
    )
  }

  save(priceList: PriceListEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(priceList), key })
  }

  /** 価格表を全ての版ごと消す。商品のどれかの版の料金が指す価格表は、triggerが削除を拒否する。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(priceList: PriceListEntity): z.infer<typeof rowSchema> {
    return {
      id: priceList.id,
      expected_revision: priceList.version.expected_revision,
      name: priceList.version.name,
      status: priceList.version.status,
      reason: priceList.version.reason,
    }
  }

  private restore(json: string) {
    return new PriceListEntity({
      version: new PriceListChangeValue(rowSchema.parse(JSON.parse(json))),
    })
  }
}
