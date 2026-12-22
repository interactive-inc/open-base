import { vehicleChange } from "@open-base/core/asset/vehicle/lib/vehicle-constraints"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/asset/vehicle/vehicles"
import type { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: vehicles, target: null }
const parse = (row: { snapshot_json: string }) => vehicleChange.parse(JSON.parse(row.snapshot_json))

/** 社用車の台帳の版。 */
export class VehicleRepository {
  static revisionOf(entity: VehicleEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      registration_number: entity.registrationNumber,
      kind: entity.kind,
      name: entity.name,
      capacity: entity.capacity,
      home_base: entity.homeBase,
      holding: entity.holding,
      holding_reference: entity.holdingReference,
      inspection_expires_on: entity.inspectionExpiresOn,
      compulsory_insurance_expires_on: entity.compulsoryInsuranceExpiresOn,
      voluntary_insurance_expires_on: entity.voluntaryInsuranceExpiresOn,
      status: entity.status,
      effective_on: entity.effectiveOn,
      reason: entity.reason,
    }
  }

  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの車両のすべての版を一覧する。名前か登録番号で検索できる。 */
  list(
    query: Readonly<{
      id?: string
      search?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    return this.c.var.revisions.read<ReturnType<typeof VehicleRepository.revisionOf>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.registration_number')), lower(${search})) > 0`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(vehicles, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 車両の最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${vehicles}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? { vehicle: parse(row), revision: row.revision } : null
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(vehicle: VehicleEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: VehicleRepository.revisionOf(vehicle),
      key,
    })
  }

  /** 車両を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
