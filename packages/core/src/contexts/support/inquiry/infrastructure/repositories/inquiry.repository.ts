import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import {
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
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
 * 名前と住所、理由が null になる。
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
    z.strictObject({ type: z.literal("employee"), employee_id: id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: z.string().nullable(),
      address: z.string().nullable(),
      corporate_number: z.string().nullable(),
    }),
  ]),
  customer_type: z.enum(["consumer", "business"]).nullable(),
  assignee_id: id.nullable(),
  status,
  reason: z.string().nullable(),
})

type InquiryRecord = z.infer<typeof recordSchema>

const storage = { table: inquiries, target: "inquiry" }

type InquiryQuery = CatalogQuery &
  Readonly<{
    person_id?: string
    organization_id?: string
    counterparty_id?: string
    employee_id?: string
    assignee_id?: string
    status?: InquiryEntity["status"]
  }>

/** 書き込みと閲覧の前に読む、問い合わせの最新の版と、引き上げと消去の有無。 */
type InquiryState = Readonly<{
  inquiry: InquiryEntity
  revision: number
  recordedAt: string
  escalated: boolean
  erased: boolean
}>

export class InquiryRepository {
  constructor(private readonly c: Context) {}

  /**
   * 問い合わせの版を一覧する。相手、担当者、状態で絞り、検索語は件名に一致させる。引き上げた事案を読めない人には、
   * 引き上げた事案の問い合わせを返さない。読んだ識別子と版を監査に残し、件名と検索語は残さない。
   */
  list(query: InquiryQuery, canReadEscalated: boolean) {
    const page = omitKeys(query, [
      "person_id",
      "organization_id",
      "counterparty_id",
      "employee_id",
      "assignee_id",
      "status",
    ])

    const field = (path: string, value: string | undefined) =>
      value === undefined ? [] : [sql`json_extract(current.snapshot_json, ${path}) = ${value}`]

    const filters: SQL[] = [
      ...field("$.requester.person_id", query.person_id),
      ...field("$.requester.organization_id", query.organization_id),
      ...field("$.requester.counterparty_id", query.counterparty_id),
      ...field("$.requester.employee_id", query.employee_id),
      ...field("$.assignee_id", query.assignee_id),
      ...field("$.status", query.status),
      ...(canReadEscalated ? [] : [sql`NOT ${this.escalated}`]),
    ]

    return this.c.var.revisions.read<InquiryRecord>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.subject'), '')), lower(${search})) > 0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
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
      status: inquiry.status,
      reason: inquiry.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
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
      status: row.status,
      reason: row.reason,
    })
  }
}
