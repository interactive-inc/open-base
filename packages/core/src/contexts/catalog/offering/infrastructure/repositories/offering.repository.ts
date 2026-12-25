import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { offeringCatalogRevisions } from "@open-base/core/database/schema/catalog/offering"
import { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"
import { OfferingChangeValue } from "@open-base/core/catalog/offering/domain/values/offering-change.value"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: offeringCatalogRevisions, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  code: z.string().optional(),
  description: z.string().optional(),
  type: z.enum(["product", "service"]),
  status: z.enum(["active", "inactive"]),
  available_from: z.string().optional(),
  available_through: z.string().optional(),
  plans: z
    .array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        prices: z.array(
          z.strictObject({
            currency: z.string(),
            price_list_id: z.string().optional(),
            amount_minor: z.number(),
            starts_on: z.string(),
            ends_on: z.string().nullable(),
          }),
        ),
      }),
    )
    .optional(),
  reason: z.string().optional(),
})

export class OfferingRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json, '$.code')), lower(${search})) > 0`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(offeringCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(offering: OfferingEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(offering), key })
  }

  /** 商品・サービスを全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(offering: OfferingEntity): z.infer<typeof rowSchema> {
    return {
      id: offering.id,
      expected_revision: offering.version.expected_revision,
      name: offering.version.name,
      code: offering.version.code,
      description: offering.version.description,
      type: offering.version.type,
      status: offering.version.status,
      available_from: offering.version.available_from,
      available_through: offering.version.available_through,
      plans: offering.version.plans,
      reason: offering.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new OfferingEntity({
      version: new OfferingChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
