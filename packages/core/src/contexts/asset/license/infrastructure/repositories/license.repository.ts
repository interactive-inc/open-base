import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { licenseRevisions } from "@open-base/core/database/schema/asset/license"
import { z } from "zod"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"
import { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: licenseRevisions, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  unit: z.string(),
  seats: z.number(),
  renews_on: z.string().nullable(),
  owner_id: z.string(),
  contract: z
    .strictObject({ id: z.string(), revision: z.number(), counterparty_id: z.string() })
    .nullable(),
  action: z.enum(["register", "amend", "end"]),
  status: z.enum(["active", "ended"]),
  reason: z.string().optional(),
  verification: sourceVerificationSchema.optional(),
})

export class LicenseRepository {
  constructor(private readonly c: Context) {}

  /** `renews_by` を指定すると、その日までに更新日が来る、終了していない契約の最新版だけを返す。 */
  async list(query: CatalogQuery & { renews_by?: string }) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json,'$.unit')),lower(${search}))>0`,
        scope:
          query.renews_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.status')='active' AND json_extract(current.snapshot_json,'$.renews_on')<=${query.renews_by}`,
      },
      query,
    )

    // 確かめていない版は null で返す。
    return rows.map((row) => ({ ...row, verification: row.verification ?? null }))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(licenseRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(license: LicenseEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(license), key })
  }

  /**
   * 契約を全ての版ごと消す。割当のどれかの版がこの契約を指している間は、trigger が
   * 拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(license: LicenseEntity): z.infer<typeof rowSchema> {
    return {
      id: license.id,
      expected_revision: license.version.expected_revision,
      name: license.version.name,
      unit: license.version.unit,
      seats: license.version.seats,
      renews_on: license.version.renews_on,
      owner_id: license.version.owner_id,
      contract: license.version.contract,
      action: license.version.action,
      status: license.status,
      reason: license.version.reason,
      verification: license.version.verification,
    }
  }

  /** 保存したJSONから契約の版を組み立てる。状態は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    const license = new LicenseEntity({
      version: new LicenseChangeValue(omitKeys(row, ["status"])),
    })

    if (license.status !== row.status) {
      throw new Error("inconsistent license")
    }

    return license
  }
}
