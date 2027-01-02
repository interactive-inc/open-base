import { chunksOf } from "@open-base/core/lib/utils"
import { z } from "zod"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import {
  campaignMembers as members,
  campaignRevisions as campaigns,
} from "@open-base/core/database/schema/marketing/campaign"
import { CampaignMemberEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign-member.entity"
import { CampaignMemberChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-member-change.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 一文で足す人数。相手の並びを、D1の一つの値の上限（2MB）に収める。 */
const ADDED_AT_ONCE = 10_000

/** 名簿の一人の、保存した項目。 */
const rowSchema = z.object({
  campaign_id: z.string(),
  type: z.enum(["lead", "person"]),
  id: z.string(),
  revision: z.number(),
  status: z.enum(["pending", "working", "done"]),
  responded_on: z.string().nullable(),
  assignee_employee_id: z.string().nullable(),
  created_by_account_id: z.string(),
  created_at: z.string(),
  updated_by_account_id: z.string(),
  updated_at: z.string(),
})

const columns = sql`member.campaign_id, member.type, member.record_id AS id, member.revision, member.status,
  member.responded_on, member.assignee_employee_id, member.created_by_account_id, member.created_at,
  member.updated_by_account_id, member.updated_at`

const storedSchema = rowSchema.extend({ idempotency_key: z.string() })

const listedSchema = rowSchema.extend({
  /** キャンペーンの手段。相手が断った手段かを確かめるのに使う。 */
  channel: z.enum(["call", "email", "fax", "post", "event", "web", "other"]),
})

type Key = Readonly<{ campaign_id: string; type: "lead" | "person"; id: string }>

type MemberQuery = Readonly<{
  campaign_id?: string | undefined
  /** この相手が入っているキャンペーンを読む。 */
  member?: Readonly<{ type: "lead" | "person"; id: string }> | undefined
  status?: z.infer<typeof rowSchema>["status"] | undefined
  assignee_employee_id?: string | undefined
  offset: number
  limit: number
}>

/**
 * キャンペーンの名簿。版を足さず今の行だけを書き換え、保存と削除は、読んだ番号が今も同じことを同じバッチで確かめる
 * （`.docs/decisions/030-keep-only-the-current-row.md`）。
 */
export class CampaignMemberRepository {
  constructor(private readonly c: Context) {}

  /** 名簿を、キャンペーンごとに状態、相手の識別子の順に一覧する。 */
  async list(query: MemberQuery) {
    const filter = and(
      query.campaign_id === undefined ? undefined : sql`member.campaign_id = ${query.campaign_id}`,
      query.member &&
        sql`member.type = ${query.member.type} AND member.record_id = ${query.member.id}`,
      query.status === undefined ? undefined : sql`member.status = ${query.status}`,
      query.assignee_employee_id === undefined
        ? undefined
        : sql`member.assignee_employee_id = ${query.assignee_employee_id}`,
    )

    const rows = await this.read(sql`SELECT ${columns}, (
        SELECT json_extract(campaign.snapshot_json, '$.channel') FROM ${campaigns} campaign
        WHERE campaign.record_id = member.campaign_id ORDER BY campaign.revision DESC LIMIT 1
      ) AS channel
      FROM ${members} member WHERE ${filter ?? sql`1`}
      ORDER BY member.campaign_id, member.status, member.record_id
      LIMIT ${query.limit} OFFSET ${query.offset}`)

    return rows.map((row) => listedSchema.parse(row))
  }

  /** 送信前の照合。読み直したときも実施中の同じ手段・名簿の版であるかを確かめる。 */
  prepareEmailCheck(key: Key, revision: number, today: string) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT c.revision FROM ${members} member
      JOIN ${campaigns} c ON c.record_id=member.campaign_id
      WHERE ${this.matches(key)} AND member.revision=${revision} AND member.status<>'done'
        AND c.revision=(SELECT max(revision) FROM ${campaigns} WHERE record_id=c.record_id)
        AND json_extract(c.snapshot_json,'$.status')='active'
        AND json_extract(c.snapshot_json,'$.channel')='email'
        AND coalesce(json_extract(c.snapshot_json,'$.starts_on')<=${today},1)
        AND coalesce(json_extract(c.snapshot_json,'$.ends_on')>=${today},1)`,
    )
  }

  /** 名簿の一人の今の行と、それが同じ人の同じ冪等キーの依頼で保存したものかを読む。 */
  async load(key: Key, idempotencyKey: string) {
    const rows = await this.read(
      sql`SELECT ${columns}, member.idempotency_key FROM ${members} member WHERE ${this.matches(key)}`,
    )

    if (rows[0] === undefined) {
      return { replay: null, latest: null }
    }

    const row = storedSchema.parse(rows[0])

    const latest = new CampaignMemberEntity({
      version: new CampaignMemberChangeValue({
        campaign_id: row.campaign_id,
        type: row.type,
        id: row.id,
        expected_revision: row.revision - 1,
        status: row.status,
        responded_on: row.responded_on,
        assignee_employee_id: row.assignee_employee_id,
      }),
    })

    const isReplay =
      row.updated_by_account_id === this.c.var.revisions.access.accountId &&
      row.idempotency_key === idempotencyKey

    return { replay: isReplay ? latest : null, latest }
  }

  /**
   * まだ当たっていない相手として、何人でも一つのバッチで足し、足した人数を返す。もう居る相手の行は変えない。読んだ後に
   * キャンペーンが消えていれば、持ち主の無い名簿を残さないよう、一人も足さずに断る。
   */
  async add(
    addition: Readonly<{
      campaign_id: string
      assignee_employee_id: string | null
      members: ReadonlyArray<Readonly<{ type: "lead" | "person"; id: string }>>
    }>,
    idempotencyKey: string,
  ) {
    const access = this.c.var.revisions.access
    const now = access.now.toISOString()
    const campaign = sql`SELECT 1 FROM ${campaigns} WHERE ${campaigns.recordId} = ${addition.campaign_id} LIMIT 1`
    const statements: D1PreparedStatement[] = []

    for (const group of chunksOf(addition.members, ADDED_AT_ONCE)) {
      const added = group.map((member) => [member.type, member.id])

      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${members} (type, record_id, campaign_id, revision, status, assignee_employee_id,
              created_by_account_id, created_at, updated_by_account_id, updated_at, idempotency_key)
            SELECT value ->> 0, value ->> 1, ${addition.campaign_id}, 1, 'pending', ${addition.assignee_employee_id},
              ${access.accountId}, ${now}, ${access.accountId}, ${now}, ${idempotencyKey}
            FROM json_each(${JSON.stringify(added)})
            WHERE EXISTS (${campaign})
            ON CONFLICT DO NOTHING`,
        ),
      )
    }

    if (statements.length === 0) {
      return 0
    }

    const results = await this.c.env.DB.batch([
      ...access.guards,
      toD1Statement(this.c.env.DB, campaign),
      ...statements,
    ])

    if (results[access.guards.length]?.results.length === 0) {
      return new NotFoundError("campaign_not_found")
    }

    return results
      .slice(access.guards.length + 1)
      .reduce((total, result) => total + result.meta.changes, 0)
  }

  /** 名簿の一人の行を書き換える。 */
  async save(entity: CampaignMemberEntity, idempotencyKey: string) {
    const access = this.c.var.revisions.access

    const failure = await this.write(
      entity.version,
      entity.version.expected_revision,
      sql`UPDATE ${members} AS member SET revision = ${entity.revision}, status = ${entity.version.status},
          responded_on = ${entity.version.responded_on},
          assignee_employee_id = ${entity.version.assignee_employee_id},
          updated_by_account_id = ${access.accountId}, updated_at = ${access.now.toISOString()},
          idempotency_key = ${idempotencyKey}
        WHERE ${this.matches(entity.version)}`,
    )

    return failure ?? { revision: entity.revision }
  }

  /** 名簿から一人の行を消す。 */
  async delete(command: Key & Readonly<{ expected_revision: number }>) {
    const failure = await this.write(
      command,
      command.expected_revision,
      sql`DELETE FROM ${members} AS member WHERE ${this.matches(command)}`,
    )

    return failure ?? { campaign_id: command.campaign_id, type: command.type, id: command.id }
  }

  /** 今の番号が読んだ番号のときだけ書く。番号が変わっていれば、理由を返す。 */
  private async write(key: Key, expectedRevision: number, statement: SQL) {
    const revision = sql`(SELECT member.revision FROM ${members} member WHERE ${this.matches(key)})`

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        batchGuard(this.c.env.DB, sql`${revision} IS ${expectedRevision}`),
        toD1Statement(this.c.env.DB, statement),
      ])

      return null
    } catch (error) {
      const rows = await this.read(sql`SELECT ${revision} AS revision`)
      const current = z.object({ revision: z.number().nullable() }).parse(rows[0]).revision

      if (current === expectedRevision) {
        throw error
      }

      return current === null
        ? new NotFoundError("campaign_member_not_found", undefined, { cause: error })
        : new ConflictError("campaign_member_revision_conflict", undefined, { cause: error })
    }
  }

  /** 文と、権限が今も同じことを確かめる文を、同じバッチで流す。 */
  private async read(statement: SQL) {
    const result = (
      await this.c.env.DB.batch<Record<string, unknown>>([
        toD1Statement(this.c.env.DB, statement),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (result === undefined) {
      throw new Error("campaign_member_read_unavailable")
    }

    return result.results
  }

  private matches(key: Key) {
    return sql`member.type = ${key.type} AND member.record_id = ${key.id} AND member.campaign_id = ${key.campaign_id}`
  }
}
