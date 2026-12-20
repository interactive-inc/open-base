import { sql } from "drizzle-orm"
import { affiliationRoleRevisions as roles } from "@open-base/core/database/schema/external/affiliation/affiliations"
import {
  affiliationRoleCommandSchema,
  type AffiliationRoleCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import type { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: roles, target: "affiliation_role" }
const parse = (row: { snapshot_json: string }) =>
  affiliationRoleCommandSchema.parse(JSON.parse(row.snapshot_json))

export type AffiliationRoleQuery = Omit<CatalogQuery, "search">

export class AffiliationRoleRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 所属の役割の版を一覧する。記録した人は各版の `actor_account_id` で返す。 */
  list(affiliationId: string, query: AffiliationRoleQuery) {
    return readCatalogRevisions<AffiliationRoleCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.affiliation_id') = ${affiliationId}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, roles, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 同じ所属の別の記録が、同じ役割を取り下げずに持っているか。 */
  async isRoleTaken(affiliationId: string, role: string, id: string) {
    const [result] = await this.c.db.batch<{ taken: number }>([
      toD1Statement(
        this.c.db,
        sql`SELECT EXISTS (
          SELECT 1 FROM ${roles} other
          WHERE other.record_id != ${id}
            AND json_extract(other.snapshot_json, '$.affiliation_id') = ${affiliationId}
            AND json_extract(other.snapshot_json, '$.role') = ${role}
            AND other.revision = (SELECT max(v.revision) FROM ${roles} v WHERE v.record_id = other.record_id)
            AND json_extract(other.snapshot_json, '$.status') = 'active'
        ) AS taken`,
      ),
      ...this.c.guards,
    ])
    return result?.results[0]?.taken === 1
  }

  save(role: AffiliationRoleEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: role.snapshot, key, references })
  }

  /** 所属の役割を全ての版ごと消し、消したことを同じバッチで監査に残す。別の所属の役割は無いものとして扱う。 */
  delete(command: CatalogDeletionCommand, affiliationId: string) {
    return deleteCatalogRecord(this.c, storage, {
      ...command,
      owner: sql`json_extract(${roles.snapshotJson}, '$.affiliation_id') = ${affiliationId}`,
    })
  }
}
