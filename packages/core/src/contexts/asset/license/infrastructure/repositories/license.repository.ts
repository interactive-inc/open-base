import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { licenseRevisions } from "@open-base/core/database/schema/asset/license/licenses"
import {
  licenseSnapshotSchema,
  type LicenseEntity,
  type LicenseSnapshot,
} from "@open-base/core/asset/license/domain/entities/license.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: licenseRevisions, target: "license" }
const parse = (row: { snapshot_json: string }) =>
  licenseSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class LicenseRepository {
  static revisionOf(entity: LicenseEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      unit: entity.unit,
      seats: entity.seats,
      renews_on: entity.renewsOn,
      owner_id: entity.ownerId,
      contract: entity.contract,
      action: entity.action,
      status: entity.status,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

  /** `renews_by` を指定すると、その日までに更新日が来る、終了していない契約の最新版だけを返す。 */
  list(query: CatalogQuery & { renews_by?: string }) {
    return this.c.var.revisions.read<LicenseSnapshot>(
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
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(licenseRevisions, {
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

  save(license: LicenseEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: LicenseRepository.revisionOf(license),
      key,
      references,
    })
  }
  /**
   * 契約を全ての版ごと消し、消したことを同じバッチで監査に残す。割当のどれかの版がこの契約を指している間は、trigger が
   * 拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
