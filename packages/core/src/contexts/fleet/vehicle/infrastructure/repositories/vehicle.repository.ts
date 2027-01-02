import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/fleet/vehicle"
import { z } from "zod"
import { VehicleEntity } from "@open-base/core/fleet/vehicle/domain/entities/vehicle.entity"
import { VehicleChangeValue } from "@open-base/core/fleet/vehicle/domain/values/vehicle-change.value"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: vehicles, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  registration_number: z.string(),
  kind: z.enum(["automobile", "large_motorcycle", "standard_motorcycle", "moped"]),
  name: z.string(),
  capacity: z.number(),
  home_base: z.string(),
  holding: z.enum(["owned", "leased", "other"]),
  holding_reference: z.string().nullable(),
  inspection_expires_on: z.string().nullable(),
  compulsory_insurance_expires_on: z.string().nullable(),
  voluntary_insurance_expires_on: z.string().nullable(),
  status: z.enum(["in_service", "out_of_service", "disposed"]),
  effective_on: z.string(),
  reason: z.string().nullable().default(null),
  verification: sourceVerificationSchema.optional(),
})

/** 社用車の台帳の版。 */
export class VehicleRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの車両のすべての版を一覧する。名前か登録番号で検索できる。 */
  async list(
    query: Readonly<{
      id?: string
      search?: string
      home_base?: string
      expires_by?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        scope: this.scope(query),
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.registration_number')), lower(${search})) > 0`,
      },
      query,
    )

    // 確かめていない版は null で返す。
    return rows.map((row) => ({ ...row, verification: row.verification ?? null }))
  }

  private scope(query: Readonly<{ home_base?: string; expires_by?: string }>) {
    return and(
      query.home_base
        ? sql`json_extract(current.snapshot_json, '$.home_base') = ${query.home_base}`
        : undefined,
      query.expires_by
        ? sql`json_extract(current.snapshot_json, '$.status') <> 'disposed' AND (
        json_extract(current.snapshot_json, '$.inspection_expires_on') <= ${query.expires_by}
        OR json_extract(current.snapshot_json, '$.compulsory_insurance_expires_on') <= ${query.expires_by}
        OR json_extract(current.snapshot_json, '$.voluntary_insurance_expires_on') <= ${query.expires_by})`
        : undefined,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(vehicles, { id, key, compare: "latest" })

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

  save(vehicle: VehicleEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(vehicle), key })
  }

  /** 車両を全ての版ごと消す。 */
  delete(command: RevisionToDelete, guard?: D1PreparedStatement) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references: guard ? [guard] : [],
    })
  }

  private toRow(vehicle: VehicleEntity): z.infer<typeof rowSchema> {
    return {
      id: vehicle.id,
      expected_revision: vehicle.version.expected_revision,
      registration_number: vehicle.version.registration_number,
      kind: vehicle.version.kind,
      name: vehicle.version.name,
      capacity: vehicle.version.capacity,
      home_base: vehicle.version.home_base,
      holding: vehicle.version.holding,
      holding_reference: vehicle.version.holding_reference,
      inspection_expires_on: vehicle.version.inspection_expires_on,
      compulsory_insurance_expires_on: vehicle.version.compulsory_insurance_expires_on,
      voluntary_insurance_expires_on: vehicle.version.voluntary_insurance_expires_on,
      status: vehicle.version.status,
      effective_on: vehicle.version.effective_on,
      reason: vehicle.version.reason,
      verification: vehicle.version.verification,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return new VehicleEntity({
      version: new VehicleChangeValue(rowSchema.parse(JSON.parse(stored.snapshot_json))),
    })
  }
}
