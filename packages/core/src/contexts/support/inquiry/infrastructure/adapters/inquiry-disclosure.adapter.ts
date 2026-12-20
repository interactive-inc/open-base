import { sql, type SQL } from "drizzle-orm"
import {
  inquiryEntries as entries,
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryLinkRevisions as links,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry/inquiries"
import { MAX_INQUIRY_DISCLOSURE } from "@open-base/core/support/inquiry/domain/inquiry-command"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Row = Readonly<{
  record_id: string
  revision: number
  actor_account_id: string
  recorded_at: string
  snapshot_json: string
}>

export type InquiryDisclosureQuery = Readonly<{ person_id: string; offset: number; limit: number }>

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
  constructor(private readonly c: CatalogStorageContext) {}

  async export(query: InquiryDisclosureQuery, canReadEscalated: boolean) {
    const { db, guards } = this.c
    const limit = Math.min(query.limit, MAX_INQUIRY_DISCLOSURE)
    const visible: SQL = canReadEscalated ? sql`1` : sql`NOT ${escalated}`
    const [ids, withheld] = await db.batch<{ record_id: string; total: number }>([
      toD1Statement(
        db,
        sql`SELECT current.record_id AS record_id FROM ${inquiries} current
          WHERE ${latest} AND ${ofPerson(query.person_id)} AND ${visible}
          ORDER BY current.record_id LIMIT ${limit} OFFSET ${query.offset}`,
      ),
      toD1Statement(
        db,
        sql`SELECT count(*) AS total FROM ${inquiries} current
          WHERE ${latest} AND ${ofPerson(query.person_id)}
            AND ${canReadEscalated ? sql`0` : escalated}`,
      ),
      ...guards,
    ])
    const inquiryIds = (ids?.results ?? []).map((row) => row.record_id)
    const selected = JSON.stringify(inquiryIds)
    const ofSelected = (table: SQL, path: string) =>
      sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${table}
        WHERE json_extract(snapshot_json, ${path}) IN (SELECT value FROM json_each(${selected}))
        ORDER BY record_id, revision`
    const [revisions, entryRows, linkRows, harassmentRows, erasureRows] = await db.batch<Row>([
      toD1Statement(db, ofSelected(sql`${inquiries}`, "$.id")),
      toD1Statement(db, ofSelected(sql`${entries}`, "$.inquiry_id")),
      toD1Statement(db, ofSelected(sql`${links}`, "$.inquiry_id")),
      toD1Statement(db, ofSelected(sql`${harassment}`, "$.inquiry_id")),
      toD1Statement(
        db,
        sql`SELECT inquiry_id AS record_id, revision, actor_account_id, erased_at AS recorded_at,
            json_object('basis', basis) AS snapshot_json
          FROM ${erasures} WHERE inquiry_id IN (SELECT value FROM json_each(${selected}))`,
      ),
      ...guards,
    ])
    const read = (rows: typeof revisions) => rows?.results ?? []
    await this.c.disclose(
      "inquiry_disclosure",
      read(revisions).map((row) => ({ id: row.record_id, revision: row.revision })),
    )
    const record = (row: Row) => {
      const { expected_revision: _, ...snapshot } = JSON.parse(row.snapshot_json) as Record<
        string,
        unknown
      >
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
