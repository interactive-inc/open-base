import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/asset/vehicle/vehicles"
import { vehicleSchema, type Vehicle } from "@open-base/core/asset/vehicle/domain/vehicle-command"
import type { VehicleEntity } from "@open-base/core/asset/vehicle/domain/entities/vehicle.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: vehicles, target: "vehicle" }
const parse = (row: { snapshot_json: string }) => vehicleSchema.parse(JSON.parse(row.snapshot_json))

/** 社用車の台帳の版。読んだ識別子と版をSystemの監査に残す。 */
export class VehicleRepository {
  constructor(private readonly c: CatalogStorageContext) {}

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
    return readCatalogRevisions<Vehicle>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.registration_number')), lower(${search})) > 0`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, vehicles, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 車両の最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const [rows] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT revision, snapshot_json FROM ${vehicles}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = rows?.results[0]
    return row ? { vehicle: parse(row), revision: row.revision } : null
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${vehicles.revision}) FROM ${vehicles}
        WHERE ${vehicles.recordId} = ${id}) = ${revision}`,
    )
  }

  save(vehicle: VehicleEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: vehicle.snapshot, key, references })
  }

  /**
   * 車両を全ての版ごと消し、消したことを同じバッチで監査に残す。運転の記録など他の業務からの参照は `references` で、
   * 削除と同じバッチで確かめる。
   */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.c, storage, { ...command, references })
  }
}
