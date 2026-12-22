import {
  ResolutionInspectionValue,
  type ResolutionInspectionCommand,
  type ResolutionInspectionStatus,
} from "@open-base/core/governance/resolution/domain/values/resolution-inspection.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  resolutionInspectionRevisions as inspections,
  resolutionMinutesRevisions as minutes,
  resolutionWrittenRevisions as proposals,
} from "@open-base/core/database/schema/governance/resolution/resolutions"
import type { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: inspections, target: "resolution_inspection" }
const parse = (row: { snapshot_json: string }) =>
  ResolutionInspectionValue.schema.parse(JSON.parse(row.snapshot_json))

export class ResolutionInspectionRepository {
  constructor(private readonly c: Context) {}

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
    const status = query.status
    const page = omitKeys(query, ["status"])
    const filters: SQL[] =
      status === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.status') = ${status}`]
    const rows = await this.c.var.revisions.read<ResolutionInspectionCommand>(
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
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(this.c.env.DB, query),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results.length ?? 0) > 0
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(inspections, {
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

  save(inspection: ResolutionInspectionEntity, key: string) {
    const command = {
      id: inspection.id,
      expected_revision: inspection.baseRevision,
      target: inspection.target,
      requester: inspection.requester,
      kinds: inspection.kinds,
      stated_reason: inspection.statedReason,
      received_on: inspection.receivedOn,
      court_permission: inspection.courtPermission,
      status: inspection.status,
      responded_on: inspection.respondedOn,
      refusal_reason: inspection.refusalReason,
      note: inspection.note,
    }
    return this.c.var.revisions.save(storage, { command, key })
  }
}
