import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { shareholderInspectionRevisions as inspections } from "@open-base/core/database/schema/governance/shareholder"
import { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import { ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"

const storage = { table: inspections, target: "shareholder_inspection" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  requester: z.strictObject({
    type: z.enum(["shareholder", "creditor", "other"]),
    name: z.string(),
  }),
  kinds: z.array(z.enum(["inspection", "copy"])),
  stated_reason: z.string(),
  received_on: z.string(),
  status: z.enum(["received", "complied", "refused"]),
  responded_on: z.string().nullable(),
  refusal_reason: z
    .enum([
      "purpose_other_than_rights",
      "obstruction_or_common_interest",
      "selling_information",
      "sold_information_within_two_years",
    ])
    .nullable(),
  note: z.string().nullable(),
})

export class ShareholderInspectionRepository {
  constructor(private readonly c: Context) {}

  /**
   * 請求の最新の版か、一つの請求のすべての版を、対応した人（記録した人）と時刻とともに返す。状態で絞り、名前や理由
   * では検索させない。請求者の名前は個人の株主の情報を読む権限がある人にだけ返す。読んだ識別子と版を監査に残す。
   */
  async list(
    query: Readonly<{
      id?: string
      status?: ShareholderInspectionValue["status"]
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(inspection: ShareholderInspectionEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(inspection), key })
  }

  private toRow(inspection: ShareholderInspectionEntity): z.infer<typeof rowSchema> {
    return {
      id: inspection.id,
      expected_revision: inspection.version.expected_revision,
      requester: inspection.version.requester,
      kinds: inspection.version.kinds,
      stated_reason: inspection.version.stated_reason,
      received_on: inspection.version.received_on,
      status: inspection.version.status,
      responded_on: inspection.version.responded_on,
      refusal_reason: inspection.version.refusal_reason,
      note: inspection.version.note,
    }
  }

  /** 保存したJSONから請求の版を組み立てる。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new ShareholderInspectionEntity({ version: new ShareholderInspectionValue(row) })
  }
}
