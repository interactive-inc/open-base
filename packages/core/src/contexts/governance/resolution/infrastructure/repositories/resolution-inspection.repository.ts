import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  resolutionInspectionRevisions as inspections,
  resolutionMinutesRevisions as minutes,
  resolutionWrittenRevisions as proposals,
} from "@open-base/core/database/schema/governance/resolution"
import { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import { ResolutionInspectionValue } from "@open-base/core/governance/resolution/domain/values/resolution-inspection.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: inspections, target: "resolution_inspection" }

/** 保存した閲覧と謄写の請求の版のJSONの形。内容の規則は `ResolutionInspectionValue` が確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  target: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("minutes"), meeting_id: z.string() }),
    z.strictObject({ type: z.literal("written_resolution"), written_resolution_id: z.string() }),
  ]),
  requester: z.strictObject({
    type: z.enum(["shareholder", "creditor", "parent_company_member", "other"]),
    name: z.string(),
  }),
  kinds: z.array(z.enum(["inspection", "copy"])),
  stated_reason: z.string(),
  received_on: z.string(),
  court_permission: z.string().nullable(),
  status: z.enum(["received", "complied", "refused"]),
  responded_on: z.string().nullable(),
  refusal_reason: z.string().nullable(),
  note: z.string().nullable(),
})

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
      status?: ResolutionInspectionValue["status"]
      history: boolean
      offset: number
      limit: number
    }>,
    personal: boolean,
  ) {
    const page = omitKeys(query, ["status"])

    const filters: SQL[] =
      query.status === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`]

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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
  async isKnownTarget(
    target:
      | Readonly<{ type: "minutes"; meeting_id: string }>
      | Readonly<{ type: "written_resolution"; written_resolution_id: string }>,
  ) {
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

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  save(inspection: ResolutionInspectionEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(inspection), key })
  }

  private toRow(inspection: ResolutionInspectionEntity): z.infer<typeof rowSchema> {
    return {
      id: inspection.version.id,
      expected_revision: inspection.version.expected_revision,
      target: inspection.version.target,
      requester: inspection.version.requester,
      kinds: inspection.version.kinds,
      stated_reason: inspection.version.stated_reason,
      received_on: inspection.version.received_on,
      court_permission: inspection.version.court_permission,
      status: inspection.version.status,
      responded_on: inspection.version.responded_on,
      refusal_reason: inspection.version.refusal_reason,
      note: inspection.version.note,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    return new ResolutionInspectionEntity({
      version: new ResolutionInspectionValue(rowSchema.parse(stored)),
    })
  }
}
