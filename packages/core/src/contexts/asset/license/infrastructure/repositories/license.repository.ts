import { sql } from "drizzle-orm"
import { licenseRevisions } from "@open-base/core/database/schema/asset/license/licenses"
import {
  licenseSnapshotSchema,
  type LicenseEntity,
  type LicenseSnapshot,
} from "@open-base/core/asset/license/domain/entities/license.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: licenseRevisions, target: "license" }
const parse = (row: { snapshot_json: string }) =>
  licenseSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class LicenseRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** `renews_by` を指定すると、その日までに更新日が来る、終了していない契約の最新版だけを返す。 */
  list(query: CatalogQuery & { renews_by?: string }) {
    return readCatalogRevisions<LicenseSnapshot>(
      this.c,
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
    const { replay, current } = await loadCatalogRevision(this.c, licenseRevisions, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(license: LicenseEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: license.snapshot, key, references })
  }
  /**
   * 契約を全ての版ごと消し、消したことを同じバッチで監査に残す。割当のどれかの版がこの契約を指している間は、trigger が
   * 拒否する。
   */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.c, storage, command)
  }
}
