import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  campaignMembers as members,
  campaignRevisions as campaigns,
} from "@open-base/core/database/schema/marketing/campaign"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  channel: z.enum(["call", "email", "fax", "post", "event", "web", "other"]),
  status: z.enum(["planned", "active", "finished", "cancelled"]),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  parent_id: z.string().nullable(),
  owner_employee_id: z.string().nullable(),
  note: z.string().nullable(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().optional(),
})

const storage = { table: campaigns, target: null }

type CampaignQuery = CatalogQuery &
  Readonly<{
    status?: z.infer<typeof rowSchema>["status"]
    channel?: z.infer<typeof rowSchema>["channel"]
    owner_employee_id?: string
    /** すぐ下に置いたキャンペーンだけを返す。 */
    parent_id?: string
    /** 始まりの日の幅。始まりの日の無いキャンペーンは返さない。 */
    starts_from?: string
    starts_until?: string
  }>

export class CampaignRepository {
  constructor(private readonly c: Context) {}

  /** キャンペーンの版を識別子の順に一覧する。検索語は名前の一部に一致させる。 */
  list(query: CampaignQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(
          this.same("$.status", query.status),
          this.same("$.channel", query.channel),
          this.same("$.owner_employee_id", query.owner_employee_id),
          this.same("$.parent_id", query.parent_id),
          query.starts_from === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.starts_on') >= ${query.starts_from}`,
          query.starts_until === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.starts_until}`,
        ),
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(campaigns, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** キャンペーンの最新の版。無ければ null。 */
  async find(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: campaigns.snapshotJson })
        .from(campaigns)
        .where(eq(campaigns.recordId, id))
        .orderBy(desc(campaigns.revision))
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /** `id` のキャンペーンが、`ancestorId` そのものか、親を何段かたどった下にあるか。 */
  isUnder(id: string, ancestorId: string) {
    return checkCondition(this.c.env.DB, this.under(id, ancestorId))
  }

  /** このキャンペーンを親にするキャンペーンが、最新の版にあるか。 */
  hasChildren(id: string) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${campaigns}
        WHERE json_extract(${campaigns.snapshotJson}, '$.parent_id') = ${id}
          AND ${isLatestCatalogRevision(storage, campaigns)})`,
    )
  }

  /** 版を一つ足す。親を持つ版は、親をたどってこのキャンペーンに戻らないことを、同じバッチで確かめる。 */
  save(campaign: CampaignEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(campaign),
      key,
      references:
        campaign.version.parent_id === null
          ? []
          : [
              batchGuard(
                this.c.env.DB,
                sql`NOT ${this.under(campaign.version.parent_id, campaign.id)}`,
              ),
            ],
    })
  }

  /** キャンペーンを、名簿と全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      dependents: [
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${members} WHERE ${members.campaignId} = ${command.id}`,
        ),
      ],
    })
  }

  /** 親を最新の版でたどる。同じキャンペーンを二度読まないので、段数を限らなくても終わる。 */
  private under(id: string, ancestorId: string): SQL {
    return sql`EXISTS (WITH RECURSIVE ancestor(id) AS (
        SELECT ${id}
        UNION
        SELECT json_extract(${campaigns.snapshotJson}, '$.parent_id')
        FROM ancestor JOIN ${campaigns} ON ${campaigns.recordId} = ancestor.id
        WHERE json_extract(${campaigns.snapshotJson}, '$.parent_id') IS NOT NULL
          AND ${isLatestCatalogRevision(storage, campaigns)}
      ) SELECT 1 FROM ancestor WHERE id = ${ancestorId})`
  }

  /** 項目が値と同じ版に絞る条件。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private same(path: string, value: string | undefined): SQL | undefined {
    return value === undefined
      ? undefined
      : sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)}) = ${value}`
  }

  private toRow(campaign: CampaignEntity): z.infer<typeof rowSchema> {
    return {
      id: campaign.id,
      expected_revision: campaign.version.expected_revision,
      name: campaign.version.name,
      channel: campaign.version.channel,
      status: campaign.version.status,
      starts_on: campaign.version.starts_on,
      ends_on: campaign.version.ends_on,
      parent_id: campaign.version.parent_id,
      owner_employee_id: campaign.version.owner_employee_id,
      note: campaign.version.note,
      reason: campaign.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new CampaignEntity({
      version: new CampaignChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
