import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, not, sql, type SQL } from "drizzle-orm"
import {
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { calendarDate } from "@open-base/core/lib/utils"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const channel = z.enum(["email", "phone", "form", "chat", "in_person", "other"])
const status = z.enum([
  "new",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed",
  "reopened",
])

/**
 * 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。消去した問い合わせでは、件名、内容、台帳にいない相手の
 * 法人番号のほかの項目、書いた理由が null になる。台帳にいない相手の会社名、役職、メールアドレス、電話と、指すリードと商談は、
 * それらを持つ前の版には無い。
 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  subject: z.string().nullable(),
  body: z.string().nullable(),
  channel,
  received_at: z.iso.datetime({ offset: true }),
  requester: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("person"),
      person_id: id,
      contact_id: id.nullable(),
    }),
    z.strictObject({ type: z.literal("organization"), organization_id: id }),
    z.strictObject({ type: z.literal("counterparty"), counterparty_id: id }),
    z.strictObject({ type: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
    z.strictObject({
      type: z.literal("unknown"),
      name: z.string().nullable(),
      organization_name: z.string().nullable().default(null),
      title: z.string().nullable().default(null),
      email: z.string().nullable().default(null),
      phone: z.string().nullable().default(null),
      address: z.string().nullable(),
      corporate_number: z.string().nullable(),
    }),
  ]),
  customer_type: z.enum(["consumer", "business"]).nullable(),
  assignee_id: id.nullable(),
  lead_id: id.nullable().default(null),
  opportunity_id: id.nullable().default(null),
  status,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().nullable().optional(),
})

const storage = { table: inquiries, target: "inquiry" }

type InquiryQuery = CatalogQuery &
  Readonly<{
    person_id?: string
    organization_id?: string
    counterparty_id?: string
    employee_id?: string
    assignee_id?: string
    lead_id?: string
    opportunity_id?: string
    status?: InquiryEntity["status"]
    retention_review?: boolean
  }>

/** 書き込みと閲覧の前に読む、問い合わせの最新の版と、引き上げと消去の有無。 */
type InquiryState = Readonly<{
  inquiry: InquiryEntity
  revision: number
  recordedAt: string
  escalated: boolean
  erased: boolean
}>

/** 番号の書き方で違う記号。番号を比べるときに除く。 */
const NUMBER_SYMBOLS = [" ", "-", "(", ")", "+", ".", "/", "ー", "‐", "−"]

export class InquiryRepository {
  constructor(private readonly c: Context) {}

  /**
   * 問い合わせの版を、受け付けた日時の順に一覧する。終了していない状態で絞ると、次に対応する問い合わせから古い順に、ほかは
   * 新しい順に返す。相手、担当者、指すリードと商談、状態で絞り、検索語は件名と、台帳にいない相手の名前、会社名、メール
   * アドレス、電話の一部に一致させる。引き上げた事案を読めない人には、引き上げた事案の問い合わせを返さない。読んだ識別子と
   * 版を監査に残し、件名、相手、検索語は残さない。
   */
  list(query: InquiryQuery, canReadEscalated: boolean) {
    const direction = query.status === undefined || query.status === "closed" ? sql`DESC` : sql`ASC`

    return this.c.var.revisions.read<z.input<typeof recordSchema>>(
      {
        ...storage,
        order: sql`julianday(${this.at("$.received_at")}) ${direction}`,
        predicate: (search) => this.matching(search),
        scope: and(
          this.same("$.requester.person_id", query.person_id),
          this.same("$.requester.organization_id", query.organization_id),
          this.same("$.requester.counterparty_id", query.counterparty_id),
          this.same("$.requester.employee_id", query.employee_id),
          this.same("$.assignee_id", query.assignee_id),
          this.same("$.lead_id", query.lead_id),
          this.same("$.opportunity_id", query.opportunity_id),
          this.same("$.status", query.status),
          query.retention_review
            ? sql`json_extract(current.snapshot_json,'$.status')='closed'
           AND NOT EXISTS(SELECT 1 FROM ${erasures} e WHERE e.inquiry_id=current.record_id)`
            : undefined,
          canReadEscalated ? undefined : not(this.escalated),
        ),
      },
      {
        id: query.id,
        search: query.search,
        history: query.history,
        offset: query.offset,
        limit: query.limit,
      },
    )
  }

  /** 本文や相手を出さず、終了済みで消去前の版に消去と同じ日付の規則を当てる。 */
  async retentionReview(
    query: InquiryQuery,
    canReadEscalated: boolean,
    today: string,
    timeZone: string,
    days: number | null,
  ) {
    const rows = await this.list(
      { ...query, retention_review: true, history: false },
      canReadEscalated,
    )

    return rows.map((row) => {
      const recorded_on = calendarDate(row.recorded_at, timeZone)
      const due_on = days === null ? null : InquiryErasureEntity.addDays(recorded_on, days)

      return {
        id: row.record_id,
        revision: row.revision,
        recorded_on,
        due_on,
        next: !due_on ? "configure_retention" : today < due_on ? "retain" : "review_preservation",
      }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(inquiries, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 問い合わせの最新の版と、引き上げと消去の有無を一度に読む。記録が無ければ null。 */
  async readState(id: string): Promise<InquiryState | null> {
    const result = (
      await this.c.env.DB.batch<{
        revision: number
        recorded_at: string
        snapshot_json: string
        escalated: number
        erased: number
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.revision AS revision, current.recorded_at AS recorded_at,
            current.snapshot_json AS snapshot_json,
            ${this.escalated} AS escalated,
            EXISTS (SELECT 1 FROM ${erasures} WHERE ${erasures.inquiryId} = current.record_id) AS erased
          FROM ${inquiries} current
          WHERE current.record_id = ${id}
          ORDER BY current.revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    if (!row) {
      return null
    }

    return {
      inquiry: this.restore(row),
      revision: row.revision,
      recordedAt: row.recorded_at,
      escalated: row.escalated === 1,
      erased: row.erased === 1,
    }
  }

  save(inquiry: InquiryEntity, key: string) {
    const command = {
      id: inquiry.id,
      expected_revision: inquiry.baseRevision,
      subject: inquiry.subject,
      body: inquiry.body,
      channel: inquiry.channel,
      received_at: inquiry.receivedAt,
      requester: inquiry.requester,
      customer_type: inquiry.customerType,
      assignee_id: inquiry.assigneeId,
      lead_id: inquiry.leadId,
      opportunity_id: inquiry.opportunityId,
      status: inquiry.status,
      reason: inquiry.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 検索語を一部に含む版に絞る条件。電話は、番号の書き方の違いを無視して比べる。 */
  private matching(search: string): SQL {
    const number = this.withoutSymbols(sql`${search.normalize("NFKC")}`)

    return sql`(instr(lower(${this.at("$.subject")}), lower(${search})) > 0
      OR instr(lower(${this.at("$.requester.name")}), lower(${search})) > 0
      OR instr(lower(${this.at("$.requester.organization_name")}), lower(${search})) > 0
      OR instr(lower(${this.at("$.requester.email")}), lower(${search})) > 0
      OR (${number} <> '' AND instr(${this.withoutSymbols(this.at("$.requester.phone"))}, ${number}) > 0))`
  }

  /** 項目が値と同じ版に絞る条件。 */
  private same(path: string, value: string | undefined): SQL | undefined {
    return value === undefined ? undefined : sql`${this.at(path)} = ${value}`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private withoutSymbols(number: SQL): SQL {
    return NUMBER_SYMBOLS.reduce(
      (rest, symbol) => sql`replace(${rest}, ${sql.raw(`'${symbol}'`)}, '')`,
      number,
    )
  }

  /** 問い合わせの行 `current` に、引き上げた事案があるか。 */
  private readonly escalated = sql`EXISTS (SELECT 1 FROM ${harassment} escalation
    WHERE json_extract(escalation.snapshot_json, '$.inquiry_id') = current.record_id
      AND json_extract(escalation.snapshot_json, '$.action') = 'escalated')`

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = recordSchema.parse(JSON.parse(stored.snapshot_json))

    return new InquiryEntity({
      id: row.id,
      baseRevision: row.expected_revision,
      subject: row.subject,
      body: row.body,
      channel: row.channel,
      receivedAt: row.received_at,
      requester: row.requester,
      customerType: row.customer_type,
      assigneeId: row.assignee_id,
      leadId: row.lead_id,
      opportunityId: row.opportunity_id,
      status: row.status,
      reason: row.reason,
    })
  }
}
