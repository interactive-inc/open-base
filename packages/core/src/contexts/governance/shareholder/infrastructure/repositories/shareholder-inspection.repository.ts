import {
  ShareholderInspectionValue,
  type ShareholderInspectionCommand,
  type ShareholderInspectionStatus,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sql, type SQL } from "drizzle-orm"
import { shareholderInspectionRevisions as inspections } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import type { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"

const storage = { table: inspections, target: "shareholder_inspection" }
const parse = (row: { snapshot_json: string }) =>
  ShareholderInspectionValue.schema.parse(JSON.parse(row.snapshot_json))

export class ShareholderInspectionRepository {
  constructor(private readonly c: Context) {}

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
    const status = query.status
    const page = omitKeys(query, ["status"])
    const filters: SQL[] =
      status === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.status') = ${status}`]
    const rows = await this.c.var.revisions.read<ShareholderInspectionCommand>(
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

  save(inspection: ShareholderInspectionEntity, key: string) {
    const command = {
      id: inspection.id,
      expected_revision: inspection.baseRevision,
      requester: inspection.requester,
      kinds: inspection.kinds,
      stated_reason: inspection.statedReason,
      received_on: inspection.receivedOn,
      status: inspection.status,
      responded_on: inspection.respondedOn,
      refusal_reason: inspection.refusalReason,
      note: inspection.note,
    }
    return this.c.var.revisions.save(storage, { command, key })
  }
}
