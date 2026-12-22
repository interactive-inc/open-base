import { vehicleChange } from "@open-base/core/asset/vehicle/lib/vehicle-constraints"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/asset/vehicle/vehicles"
import type { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: vehicles, target: "vehicle" }
const parse = (row: { snapshot_json: string }) => vehicleChange.parse(JSON.parse(row.snapshot_json))

/** 社用車の台帳の版。読んだ識別子と版をSystemの監査に残す。 */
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

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${vehicles.revision}) FROM ${vehicles}
        WHERE ${vehicles.recordId} = ${id}) = ${revision}`,
    )
  }

  save(vehicle: VehicleEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: VehicleRepository.revisionOf(vehicle),
      key,
      references,
    })
  }

  /**
   * 車両を全ての版ごと消し、消したことを同じバッチで監査に残す。運転の記録など他の業務からの参照は `references` で、
   * 削除と同じバッチで確かめる。
   */
  delete(command: RevisionToDelete, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references,
    })
  }
}
