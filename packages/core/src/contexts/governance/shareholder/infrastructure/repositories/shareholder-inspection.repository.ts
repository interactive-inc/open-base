import { z } from "zod"
import { shareholderFieldsRules } from "@open-base/core/governance/shareholder/lib/shareholder-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { shareholderInspectionRevisions as inspections } from "@open-base/core/database/schema/governance/shareholder"
import type { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"

const storage = { table: inspections, target: "shareholder_inspection" }

/** 閲覧と謄写の請求の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z
  .strictObject({
    id: shareholderFieldsRules.id,
    expected_revision: shareholderFieldsRules.revision,
    requester: z.strictObject({
      type: z.enum(["shareholder", "creditor", "other"]),
      name: shareholderFieldsRules.asGiven(300),
    }),
    kinds: shareholderFieldsRules.distinct(z.enum(["inspection", "copy"]), 1, 2),
    stated_reason: shareholderFieldsRules.text(3000),
    received_on: shareholderFieldsRules.date,
    status: z.enum(["received", "complied", "refused"]),
    responded_on: shareholderFieldsRules.date.nullable(),
    refusal_reason: z
      .enum([
        "purpose_other_than_rights",
        "obstruction_or_common_interest",
        "selling_information",
        "sold_information_within_two_years",
      ])
      .nullable(),
    note: shareholderFieldsRules.text(1000).nullable(),
  })
  .refine(
    (value) => (value.status === "received") === (value.responded_on === null),
    "a response has the responded date and a received request does not",
  )
  .refine(
    (value) => (value.status === "refused") === (value.refusal_reason !== null),
    "a refusal has one reason and other states have none",
  )

type ShareholderInspectionRecord = Readonly<z.infer<typeof recordSchema>>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

export class ShareholderInspectionRepository {
  constructor(private readonly c: Context) {}

  /**
   * 請求の最新の版か、一つの請求のすべての版を、対応した人（記録した人）と時刻とともに返す。状態で絞り、名前や理由
   * では検索させない。請求者の名前は個人の株主の情報を読む権限がある人にだけ返す。読んだ識別子と版を監査に残す。
   */
  async list(
    query: Readonly<{
      id?: string
      status?: ShareholderInspectionRecord["status"]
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

    const rows = await this.c.var.revisions.read<ShareholderInspectionRecord>(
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
