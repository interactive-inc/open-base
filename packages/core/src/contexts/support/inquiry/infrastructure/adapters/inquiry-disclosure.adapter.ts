import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL, type SQLWrapper } from "drizzle-orm"
import {
  inquiryEntries as entries,
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryLinkRevisions as links,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Row = Readonly<{
  record_id: string
  revision: number
  actor_account_id: string
  recorded_at: string
  snapshot_json: string
}>

type InquiryDisclosureQuery = Readonly<{ person_id: string; offset: number; limit?: number }>

/** 問い合わせを引き上げた事案があるか。 */
const escalated = sql`EXISTS (SELECT 1 FROM ${harassment} escalation
  WHERE json_extract(escalation.snapshot_json, '$.inquiry_id') = current.record_id
    AND json_extract(escalation.snapshot_json, '$.action') = 'escalated')`

/** 人物を相手とする問い合わせか。相手が人物か、台帳にいない相手を人物に結び付けた確定が最新の版にある。 */
function ofPerson(personId: string) {
  return sql`(json_extract(current.snapshot_json, '$.requester.person_id') = ${personId}
    OR EXISTS (SELECT 1 FROM ${links} link
      WHERE json_extract(link.snapshot_json, '$.inquiry_id') = current.record_id
        AND json_extract(link.snapshot_json, '$.target.person_id') = ${personId}
        AND json_extract(link.snapshot_json, '$.status') = 'confirmed'
        AND link.revision = (SELECT max(v.revision) FROM ${links} v WHERE v.record_id = link.record_id)))`
}

const latest = sql`current.revision = (SELECT max(v.revision) FROM ${inquiries} v WHERE v.record_id = current.record_id)`

/**
 * 本人の開示の求めに応じて、人物を相手とする問い合わせを、版、経過、結び付け、事案、消去の記録まで書き出す。引き上げた
 * 事案を読めない人には、引き上げた事案の問い合わせを返さず、件数だけを返す。書き出した問い合わせの識別子と版を、
 * 返す前に監査に残す。
 */
export class InquiryDisclosureAdapter {
  /** 一度に返す問い合わせの上限。省いたときの件数にもする。 */
  private static readonly MAX_INQUIRIES = 50

  constructor(private readonly c: Context) {}

  async export(query: InquiryDisclosureQuery, canReadEscalated: boolean) {
    const limit = Math.min(
      query.limit ?? InquiryDisclosureAdapter.MAX_INQUIRIES,
      InquiryDisclosureAdapter.MAX_INQUIRIES,
    )

    const visible: SQL = canReadEscalated ? sql`1` : sql`NOT ${escalated}`

    const batch3 = await this.c.env.DB.batch<{ record_id: string; total: number }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS record_id FROM ${inquiries} current
          WHERE ${latest} AND ${ofPerson(query.person_id)} AND ${visible}
          ORDER BY current.record_id LIMIT ${limit} OFFSET ${query.offset}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS total FROM ${inquiries} current
          WHERE ${latest} AND ${ofPerson(query.person_id)}
            AND ${canReadEscalated ? sql`0` : escalated}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const ids = batch3[0]
    const withheld = batch3[1]
    const inquiryIds = (ids?.results ?? []).map((row) => row.record_id)
    const selected = JSON.stringify(inquiryIds)

    const ofSelected = (table: SQLWrapper, inquiryId: SQL) =>
      sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${table}
        WHERE ${inquiryId} IN (SELECT value FROM json_each(${selected}))
        ORDER BY record_id, revision`

    const subject = sql`json_extract(snapshot_json, '$.inquiry_id')`

    const batch2 = await this.c.env.DB.batch<Row>([
      toD1Statement(this.c.env.DB, ofSelected(inquiries, sql`record_id`)),
      toD1Statement(this.c.env.DB, ofSelected(entries, subject)),
      toD1Statement(this.c.env.DB, ofSelected(links, subject)),
      toD1Statement(this.c.env.DB, ofSelected(harassment, subject)),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT inquiry_id AS record_id, revision, actor_account_id, erased_at AS recorded_at,
            json_object('basis', basis) AS snapshot_json
          FROM ${erasures} WHERE inquiry_id IN (SELECT value FROM json_each(${selected}))`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const revisions = batch2[0]
    const entryRows = batch2[1]
    const linkRows = batch2[2]
    const harassmentRows = batch2[3]
    const erasureRows = batch2[4]
    const read = (rows: typeof revisions) => rows?.results ?? []

    await this.c.var.revisions.access.disclose(
      "inquiry_disclosure",
      read(revisions).map((row) => ({ id: row.record_id, revision: row.revision })),
    )

    const record = (row: Row) => {
      const snapshot = omitKeys(JSON.parse(row.snapshot_json) as Record<string, unknown>, [
        "expected_revision",
      ])

      return {
        ...snapshot,
        inquiry_id: (snapshot.inquiry_id ?? snapshot.id) as string,
        revision: row.revision,
        actor_account_id: row.actor_account_id,
        recorded_at: row.recorded_at,
      }
    }

    const of = (rows: typeof revisions, id: string) =>
      read(rows)
        .map(record)
        .filter((row) => row.inquiry_id === id)

    return {
      person_id: query.person_id,
      inquiries: inquiryIds.map((id) => ({
        id,
        revisions: of(revisions, id),
        entries: of(entryRows, id),
        links: of(linkRows, id),
        harassment: of(harassmentRows, id),
        erasure:
          read(erasureRows)
            .filter((row) => row.record_id === id)
            .map((row) => ({
              basis: (JSON.parse(row.snapshot_json) as { basis: string }).basis,
              erased_at: row.recorded_at,
              actor_account_id: row.actor_account_id,
              revision: row.revision,
            }))[0] ?? null,
      })),
      withheld_escalated: Number(withheld?.results[0]?.total ?? 0),
      next_offset: inquiryIds.length === limit ? query.offset + limit : null,
    }
  }
}
