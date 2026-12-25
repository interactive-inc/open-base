import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import {
  activityRecords as records,
  activityReferences as references,
} from "@open-base/core/database/schema/commerce/activity"
import { z } from "zod"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const referencesSchema = z.array(
  z.strictObject({
    type: z.enum([
      "person",
      "organization",
      "lead",
      "opportunity",
      "contract",
      "campaign",
      "employee",
    ]),
    id: z.string(),
  }),
)

/** 保存した活動の形。指す記録は、並びの順のJSONで読む。 */
const rowSchema = z.object({
  id: z.string(),
  revision: z.number(),
  name: z.string(),
  channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]),
  status: z.enum(["planned", "done", "cancelled"]),
  outcome: z.enum(["connected", "absent", "unanswered", "refused"]).nullable(),
  owner_employee_id: z.string().nullable(),
  activity_on: z.string(),
  starts_at: z.string().nullable(),
  ends_at: z.string().nullable(),
  location: z.string().nullable(),
  references: z
    .string()
    .transform((value) => JSON.parse(value) as unknown)
    .pipe(referencesSchema),
})

const columns = sql`record.id, record.revision, record.name, record.channel, record.status, record.outcome,
  record.owner_employee_id, record.activity_on, record.starts_at, record.ends_at, record.location,
  (SELECT json_group_array(json_object('type', type, 'id', record_id)) FROM (
    SELECT type, record_id FROM ${references} WHERE activity_id = record.id ORDER BY position
  )) AS "references"`

/** 再送を見分けるために、最後に直した人と、その依頼の冪等キーも読む。 */
const storedSchema = rowSchema.extend({
  updated_by_account_id: z.string(),
  idempotency_key: z.string(),
  notes: z.string(),
})

const listedSchema = rowSchema.extend({
  created_by_account_id: z.string(),
  created_at: z.string(),
  updated_by_account_id: z.string(),
  updated_at: z.string(),
  notes_excerpt: z.string(),
  has_more_notes: z.number().transform((value) => value === 1),
  /** 本文の全て。一件を指定したときだけ返す。 */
  notes: z.string().optional(),
})

type Row = z.infer<typeof rowSchema>

/** 一覧の絞り込み。`references` は、どれか一つでも指している活動を選ぶ。 */
type ActivityQuery = Readonly<{
  id?: string | undefined
  references: ReadonlyArray<Row["references"][number]>
  owner_employee_id?: string | undefined
  status?: Row["status"] | undefined
  channel?: Row["channel"] | undefined
  outcome?: NonNullable<Row["outcome"]> | undefined
  from?: string | undefined
  to?: string | undefined
  search?: string | undefined
  offset: number
  limit: number
}>

/**
 * 活動と、活動が指す記録。版を足さず今の行だけを書き換え、保存と削除は、読んだ番号が今も同じことを同じバッチで
 * 確かめる（`.docs/decisions/030-keep-only-the-current-row.md`）。
 */
export class ActivityRepository {
  constructor(private readonly c: Context) {}

  /**
   * 活動を一覧する。予定だけを読むときは日の早い順、ほかは新しい順に返す。本文は、応答が大きくなりすぎないように、
   * 先頭の500字と続きがあるかを返し、一件を指定したときだけ全てを返す。
   */
  async list(query: ActivityQuery) {
    const isReferenced = query.references.length > 0
    // 指す記録で絞るときは、写した日と状態を読む。記録ごとの活動が、索引の中で日の順に並んでいる。
    const dated = isReferenced ? sql`reference` : sql`record`
    const direction = query.status === "planned" ? sql`ASC` : sql`DESC`

    const filter = and(
      isReferenced ? this.refersToAny(query.references) : undefined,
      query.id === undefined ? undefined : sql`record.id = ${query.id}`,
      query.owner_employee_id === undefined
        ? undefined
        : sql`record.owner_employee_id = ${query.owner_employee_id}`,
      query.status === undefined ? undefined : this.hasStatus(dated, query.status),
      query.channel === undefined ? undefined : sql`record.channel = ${query.channel}`,
      query.outcome === undefined ? undefined : sql`record.outcome = ${query.outcome}`,
      query.from === undefined ? undefined : sql`${dated}.activity_on >= ${query.from}`,
      query.to === undefined ? undefined : sql`${dated}.activity_on <= ${query.to}`,
      query.search === undefined
        ? undefined
        : sql`(instr(lower(record.name), lower(${query.search})) > 0
            OR instr(lower(record.notes), lower(${query.search})) > 0)`,
    )

    const source = isReferenced
      ? sql`${references} reference JOIN ${records} record ON record.id = reference.activity_id`
      : sql`${records} record`

    // 先に並びと件数を決め、残った活動だけの本文と指す記録を読む。同じ活動が重なるのは、二つ以上の記録で絞るときだけ。
    // いつも重なりを除くと、日の索引でなく全ての活動を読む。
    const distinct = query.references.length > 1 ? sql`DISTINCT` : sql``

    const page = sql`SELECT ${distinct} ${dated}.activity_on AS activity_on, record.id AS id FROM ${source}
      ${filter === undefined ? sql`` : sql`WHERE ${filter}`}
      ORDER BY 1 ${direction}, 2 ${direction} LIMIT ${query.limit} OFFSET ${query.offset}`

    const rows = await this.read(sql`SELECT ${columns},
        record.created_by_account_id, record.created_at, record.updated_by_account_id, record.updated_at,
        substr(record.notes, 1, 500) AS notes_excerpt, substr(record.notes, 1, 500) <> record.notes AS has_more_notes
        ${query.id === undefined ? sql`` : sql`, record.notes`}
      FROM (${page}) page CROSS JOIN ${records} record ON record.id = page.id
      ORDER BY page.activity_on ${direction}, page.id ${direction}`)

    return rows.map((row) => listedSchema.parse(row))
  }

  /** 今の活動と、それが同じ人の同じ冪等キーの依頼で保存したものかを読む。 */
  async load(id: string, key: string) {
    const rows = await this.read(sql`SELECT ${columns},
        record.updated_by_account_id, record.idempotency_key, record.notes
      FROM ${records} record WHERE record.id = ${id}`)

    if (rows[0] === undefined) {
      return { replay: null, latest: null }
    }

    const row = storedSchema.parse(rows[0])

    const latest = new ActivityEntity({
      version: new ActivityChangeValue({
        id: row.id,
        expected_revision: row.revision - 1,
        name: row.name,
        channel: row.channel,
        status: row.status,
        outcome: row.outcome,
        owner_employee_id: row.owner_employee_id,
        activity_on: row.activity_on,
        starts_at: row.starts_at,
        ends_at: row.ends_at,
        location: row.location,
        references: row.references,
        notes: row.notes,
      }),
    })

    const isReplay =
      row.updated_by_account_id === this.c.var.revisions.access.accountId &&
      row.idempotency_key === key

    return { replay: isReplay ? latest : null, latest }
  }

  /** 活動の行を足すか書き換え、指す記録を入れ直す。 */
  async save(entity: ActivityEntity, key: string) {
    const access = this.c.var.revisions.access

    const current = {
      revision: entity.revision,
      name: entity.version.name,
      channel: entity.version.channel,
      status: entity.version.status,
      outcome: entity.version.outcome,
      ownerEmployeeId: entity.version.owner_employee_id,
      activityOn: entity.version.activity_on,
      startsAt: entity.version.starts_at,
      endsAt: entity.version.ends_at,
      location: entity.version.location,
      updatedByAccountId: access.accountId,
      updatedAt: access.now.toISOString(),
      idempotencyKey: key,
      notes: entity.version.notes,
    }

    const failure = await this.write(entity.id, entity.version.expected_revision, [
      toD1Statement(
        this.c.env.DB,
        this.c.var.database
          .insert(records)
          .values({
            id: entity.id,
            createdByAccountId: current.updatedByAccountId,
            createdAt: current.updatedAt,
            ...current,
          })
          .onConflictDoUpdate({ target: records.id, set: current }),
      ),
      toD1Statement(
        this.c.env.DB,
        sql`DELETE FROM ${references} WHERE ${references.activityId} = ${entity.id}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${references} (type, record_id, activity_id, activity_on, status, position)
          SELECT json_extract(value, '$.type'), json_extract(value, '$.id'), ${entity.id},
            ${current.activityOn}, ${current.status}, key
          FROM json_each(${JSON.stringify(entity.version.references)})`,
      ),
    ])

    return failure ?? { id: entity.id, revision: entity.revision }
  }

  /** 活動を消す。指す記録の行は、外部キーが一緒に消す。 */
  async delete(command: RevisionToDelete) {
    const failure = await this.write(command.id, command.expected_revision, [
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${records} WHERE ${records.id} = ${command.id}`),
    ])

    return failure ?? { id: command.id }
  }

  /** 今の番号が読んだ番号のときだけ書く。番号が変わっていれば、理由を返す。 */
  private async write(
    id: string,
    expectedRevision: number,
    statements: ReadonlyArray<D1PreparedStatement>,
  ) {
    const revision = sql`(SELECT ${records.revision} FROM ${records} WHERE ${records.id} = ${id})`

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        batchGuard(this.c.env.DB, sql`coalesce(${revision}, 0) = ${expectedRevision}`),
        ...statements,
      ])

      return null
    } catch (error) {
      const rows = await this.read(sql`SELECT ${revision} AS revision`)
      const current = z.object({ revision: z.number().nullable() }).parse(rows[0]).revision

      if (current === expectedRevision || (current === null && expectedRevision === 0)) {
        throw error
      }

      return current === null
        ? new NotFoundError("activity_not_found", undefined, { cause: error })
        : new ConflictError("activity_revision_conflict", undefined, { cause: error })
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
      throw new Error("activity_read_unavailable")
    }

    return result.results
  }

  /** 一つだけなら等号で比べる。索引の順に読めるので、活動の多い取引先でも最初のページで止まる。 */
  private refersToAny(targets: ActivityQuery["references"]) {
    return targets.length === 1
      ? sql`reference.type = ${targets[0]?.type} AND reference.record_id = ${targets[0]?.id}`
      : sql`(reference.type, reference.record_id) IN (
          SELECT json_extract(value, '$.type'), json_extract(value, '$.id')
          FROM json_each(${JSON.stringify(targets)}))`
  }

  /** 予定だけの索引は、条件の値が文に書いてあるときだけ使われる。 */
  private hasStatus(table: SQL, status: Row["status"]) {
    return status === "planned"
      ? sql`${table}.status = 'planned'`
      : sql`${table}.status = ${status}`
  }
}
