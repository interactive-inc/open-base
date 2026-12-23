import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  resolutionInspectionRevisions as inspections,
  resolutionMinutesRevisions as minutes,
  resolutionWrittenRevisions as proposals,
} from "@open-base/core/database/schema/governance/resolution"
import type { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: inspections, target: "resolution_inspection" }

/** 閲覧と謄写の請求の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    target: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("minutes"), meeting_id: resolutionFieldsRules.id }),
      z.strictObject({
        type: z.literal("written_resolution"),
        written_resolution_id: resolutionFieldsRules.id,
      }),
    ]),
    requester: z.strictObject({
      type: z.enum(["shareholder", "creditor", "parent_company_member", "other"]),
      name: resolutionFieldsRules.asGiven(300),
    }),
    kinds: resolutionFieldsRules.distinct(z.enum(["inspection", "copy"]), 1, 2),
    stated_reason: resolutionFieldsRules.text(3000),
    received_on: resolutionFieldsRules.date,
    court_permission: resolutionFieldsRules.text(500).nullable(),
    status: z.enum(["received", "complied", "refused"]),
    responded_on: resolutionFieldsRules.date.nullable(),
    refusal_reason: resolutionFieldsRules.text(1000).nullable(),
    note: resolutionFieldsRules.text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has a reason and other states have none",
  )

type ResolutionInspectionRecord = Readonly<z.infer<typeof recordSchema>>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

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
      status?: ResolutionInspectionRecord["status"]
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

    const rows = await this.c.var.revisions.read<ResolutionInspectionRecord>(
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
  async isKnownTarget(target: ResolutionInspectionRecord["target"]) {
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
