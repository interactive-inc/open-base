import { eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  resolutionInspectionRevisions as inspections,
  resolutionMinutesRevisions as minutes,
  resolutionWrittenRevisions as proposals,
} from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  resolutionInspectionCommandSchema,
  type ResolutionInspectionCommand,
  type ResolutionInspectionStatus,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: inspections, target: "resolution_inspection" }
const parse = (row: { snapshot_json: string }) =>
  resolutionInspectionCommandSchema.parse(JSON.parse(row.snapshot_json))

export class ResolutionInspectionRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 請求の最新の版か、一つの請求のすべての版を、対応した人（記録した人）と時刻とともに返す。状態で絞り、名前や理由では
   * 検索させない。請求者の名前は請求を扱う権限のある人にだけ返す。読んだ識別子と版を監査に残し、名前を返しうる読み取り
   * は対象を分ける。
   */
  async list(
    query: Readonly<{
      id?: string
      status?: ResolutionInspectionStatus
      history: boolean
      offset: number
      limit: number
    }>,
    personal: boolean,
  ) {
    const { status, ...page } = query
    const filters: SQL[] =
      status === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.status') = ${status}`]
    const rows = await readCatalogRevisions<ResolutionInspectionCommand>(
      this.c,
      {
        ...storage,
        target: personal ? "resolution_inspection_personal" : storage.target,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
    return rows.map((row) =>
      personal ? row : { ...row, requester: { type: row.requester.type, name: null } },
    )
  }

  /** 請求の対象が記録されているか。議事録は版が一つでもあるもの、決議の省略は提案が記録されたもの。 */
  async isKnownTarget(target: ResolutionInspectionCommand["target"]) {
    const query =
      target.type === "minutes"
        ? new QueryBuilder()
            .select({ one: sql<number>`1` })
            .from(minutes)
            .where(eq(minutes.recordId, target.meeting_id))
            .limit(1)
        : new QueryBuilder()
            .select({ one: sql<number>`1` })
            .from(proposals)
            .where(eq(proposals.recordId, target.written_resolution_id))
            .limit(1)
    const [result] = await this.c.db.batch([toD1Statement(this.c.db, query), ...this.c.guards])
    return (result?.results.length ?? 0) > 0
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

  save(inspection: ResolutionInspectionEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: inspection.snapshot, key })
  }
}
