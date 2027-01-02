import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した版のJSONの形。指すリードとキャンペーン、始まった日、説明、状態は、それらを持つ前の版には無い。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  customer_id: z.string().nullable(),
  stage_id: z.string(),
  close_on: z.string().nullable(),
  amount_yen: z.number().nullable(),
  partial_won_yen: z.number().optional(),
  owner_employee_id: z.string().nullable(),
  organization_unit_id: z.string().nullable(),
  stakeholders: z.array(z.strictObject({ person_id: z.string(), role: z.string().nullable() })),
  lead_id: z.string().nullable().default(null),
  campaign_id: z.string().nullable().default(null),
  opened_on: z.string().nullable().default(null),
  description: z.string().nullable().default(null),
  status: z.enum(["active", "cancelled"]).default("active"),
  loss_reason: z.string().optional(),
  reason: z.string().optional(),
})

const storage = { table: opportunityCatalogRevisions, target: null }

type OpportunityQuery = CatalogQuery &
  Readonly<{
    from?: string | undefined
    to?: string | undefined
    stage_id?: string
    owner_employee_id?: string
    organization_unit_id?: string
    lead_id?: string
    /** 絞るキャンペーンの識別子を `id` の列で選ぶ副問い合わせ。下に置いたキャンペーンを含めて、入口が渡す。 */
    campaigns?: SQL | undefined
    status?: "active" | "cancelled" | undefined
  }>

export class OpportunityRepository {
  constructor(private readonly c: Context) {}

  /**
   * 商談の最新の版か、一つの商談のすべての版を返す。段階、担当、リード、キャンペーンで絞るときは、返す版の値を比べる。検索語は
   * 名前のほか、取引先と関係者の識別子に一致させる。取り消した商談は、状態で絞るか、識別子で一つを読むときだけ返す。
   */
  async list(query: OpportunityQuery) {
    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.customer_id')=${search} OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json,'$.stakeholders') stakeholder WHERE json_extract(stakeholder.value,'$.person_id')=${search})`,
        scope: and(
          query.from
            ? sql`json_extract(current.snapshot_json, '$.close_on') >= ${query.from}`
            : undefined,
          query.to
            ? sql`json_extract(current.snapshot_json, '$.close_on') <= ${query.to}`
            : undefined,
          this.same("$.stage_id", query.stage_id),
          this.same("$.owner_employee_id", query.owner_employee_id),
          this.same("$.organization_unit_id", query.organization_unit_id),
          this.same("$.lead_id", query.lead_id),
          query.campaigns &&
            sql`json_extract(current.snapshot_json, '$.campaign_id') IN (SELECT id FROM (${query.campaigns}))`,
          this.inStatus(query),
        ),
      },
      query,
    )

    return rows.map((row) => ({
      ...row,
      lead_id: row.lead_id ?? null,
      campaign_id: row.campaign_id ?? null,
      opened_on: row.opened_on ?? null,
      description: row.description ?? null,
      status: row.status ?? "active",
    }))
  }

  /** 受注を集計中に商談が訂正、取消、削除されていないか、読んだ版で確かめる。 */
  areCurrent(rows: readonly { id: string; revision: number }[]) {
    const versions = rows.map((row) => ({ id: row.id, revision: row.revision }))

    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS(SELECT 1 FROM json_each(${JSON.stringify(versions)}) seen WHERE
      (SELECT max(revision) FROM ${opportunityCatalogRevisions} WHERE record_id=json_extract(seen.value,'$.id'))
      IS NOT json_extract(seen.value,'$.revision'))`,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(opportunityCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay ? this.restore(JSON.parse(loaded.replay.snapshot_json)) : null

    // 省略時に引き継いだ値は、再送したときだけ元の版から確かめる。
    const beforeReplay =
      replay && replay.id === id && replay.revision > 1
        ? await this.c.var.revisions.snapshot(
            opportunityCatalogRevisions,
            { id, revision: replay.revision - 1 },
            (stored) => this.restore(stored),
          )
        : null

    return {
      replay,
      beforeReplay,
      latest: loaded.current ? this.restore(JSON.parse(loaded.current.snapshot_json)) : null,
    }
  }

  /** 最初の版。記録が無ければ null。 */
  first(id: string) {
    return this.c.var.revisions.snapshot(
      opportunityCatalogRevisions,
      { id, revision: 1 },
      (stored) => this.restore(stored),
    )
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(opportunity: OpportunityEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(opportunity),
      key,
    })
  }

  /** 商談を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  /** 項目が値と同じ版に絞る条件。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private same(path: string, value: string | undefined) {
    return value === undefined
      ? undefined
      : sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)}) = ${value}`
  }

  /** 状態で絞る条件。値を束縛すると取り消した商談の索引が使われないので、文に直に書く。 */
  private inStatus(query: OpportunityQuery) {
    if (query.status === "cancelled") {
      return sql`json_extract(current.snapshot_json, '$.status') = 'cancelled'`
    }

    return query.status === "active" || query.id === undefined
      ? sql`json_extract(current.snapshot_json, '$.status') IS NOT 'cancelled'`
      : undefined
  }

  private toRow(opportunity: OpportunityEntity): z.infer<typeof rowSchema> {
    return {
      id: opportunity.id,
      expected_revision: opportunity.version.expected_revision,
      name: opportunity.version.name,
      customer_id: opportunity.version.customer_id,
      stage_id: opportunity.version.stage_id,
      close_on: opportunity.version.close_on,
      amount_yen: opportunity.version.amount_yen,
      partial_won_yen: opportunity.version.partial_won_yen ?? undefined,
      owner_employee_id: opportunity.version.owner_employee_id,
      organization_unit_id: opportunity.version.organization_unit_id,
      stakeholders: opportunity.version.stakeholders,
      lead_id: opportunity.version.lead_id ?? null,
      campaign_id: opportunity.version.campaign_id ?? null,
      opened_on: opportunity.version.opened_on ?? null,
      description: opportunity.version.description ?? null,
      status: opportunity.version.status ?? "active",
      loss_reason: opportunity.version.loss_reason,
      reason: opportunity.version.reason,
    }
  }

  private restore(stored: unknown) {
    return new OpportunityEntity({
      version: new OpportunityChangeValue(rowSchema.parse(stored)),
    })
  }
}
