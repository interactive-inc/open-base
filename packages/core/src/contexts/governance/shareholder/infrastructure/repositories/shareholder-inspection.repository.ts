import { sql, type SQL } from "drizzle-orm"
import { shareholderInspectionRevisions as inspections } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import {
  shareholderInspectionCommandSchema,
  type ShareholderInspectionCommand,
  type ShareholderInspectionStatus,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"
import type { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: inspections, target: "shareholder_inspection" }
const parse = (row: { snapshot_json: string }) =>
  shareholderInspectionCommandSchema.parse(JSON.parse(row.snapshot_json))

export class ShareholderInspectionRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 請求の最新の版か、一つの請求のすべての版を、対応した人（記録した人）と時刻とともに返す。状態で絞り、名前や理由
   * では検索させない。請求者の名前は個人の株主の情報を読む権限がある人にだけ返す。読んだ識別子と版を監査に残す。
   */
  async list(
    query: Readonly<{
      id?: string
      status?: ShareholderInspectionStatus
      history: boolean
      offset: number
      limit: number
    }>,
    personal: boolean,
  ) {
    const { status, ...page } = query
    const filters: SQL[] =
      status === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.status') = ${status}`]
    const rows = await readCatalogRevisions<ShareholderInspectionCommand>(
      this.c,
      {
        ...storage,
        target: personal ? "shareholder_inspection_personal" : storage.target,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
    return rows.map((row) =>
      personal ? row : { ...row, requester: { type: row.requester.type, name: null } },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, inspections, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(inspection: ShareholderInspectionEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: inspection.snapshot, key })
  }
}
