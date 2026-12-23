import { z } from "zod"
import {
  inquiryFieldsRules,
  type InquiryStatus,
} from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import {
  inquiryErasures as erasures,
  inquiryHarassmentRevisions as harassment,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import type { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。消去した問い合わせでは、件名、内容、台帳にいない相手の
 * 名前と住所、理由が null になる。
 */
const recordSchema = z.strictObject({
  id: inquiryFieldsRules.id,
  expected_revision: inquiryFieldsRules.revision,
  subject: z.string().nullable(),
  body: z.string().nullable(),
  channel: z.enum(inquiryFieldsRules.INQUIRY_CHANNELS),
  received_at: z.iso.datetime({ offset: true }),
  requester: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("person"),
      person_id: inquiryFieldsRules.id,
      contact_id: inquiryFieldsRules.id.nullable(),
    }),
    z.strictObject({ type: z.literal("organization"), organization_id: inquiryFieldsRules.id }),
    z.strictObject({ type: z.literal("counterparty"), counterparty_id: inquiryFieldsRules.id }),
    z.strictObject({ type: z.literal("employee"), employee_id: inquiryFieldsRules.id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: z.string().nullable(),
      address: z.string().nullable(),
      corporate_number: z.string().nullable(),
    }),
  ]),
  customer_type: z.enum(inquiryFieldsRules.CUSTOMER_TYPES).nullable(),
  assignee_id: inquiryFieldsRules.id.nullable(),
  status: z.enum(inquiryFieldsRules.INQUIRY_STATUSES),
  reason: z.string().nullable(),
})

export type InquiryRecord = z.infer<typeof recordSchema>

const storage = { table: inquiries, target: "inquiry" }
const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 問い合わせを引き上げた事案があるか。`record` は問い合わせの識別子の列か値。 */
function escalatedInquiry(record: SQL) {
  return sql`EXISTS (SELECT 1 FROM ${harassment} escalation
    WHERE json_extract(escalation.snapshot_json, '$.inquiry_id') = ${record}
      AND json_extract(escalation.snapshot_json, '$.action') = 'escalated')`
}

type InquiryQuery = CatalogQuery &
  Readonly<{
    person_id?: string
    organization_id?: string
    counterparty_id?: string
    employee_id?: string
    assignee_id?: string
    status?: InquiryStatus
  }>

/** 書き込みと閲覧の前に読む、問い合わせの最新の版と、引き上げと消去の有無。 */
type InquiryState = Readonly<{
  inquiry: InquiryRecord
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
    const person_id = query.person_id
    const organization_id = query.organization_id
    const counterparty_id = query.counterparty_id
    const employee_id = query.employee_id
    const assignee_id = query.assignee_id
    const status = query.status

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
      ...field("$.requester.person_id", person_id),
      ...field("$.requester.organization_id", organization_id),
      ...field("$.requester.counterparty_id", counterparty_id),
      ...field("$.requester.employee_id", employee_id),
      ...field("$.assignee_id", assignee_id),
      ...field("$.status", status),
      ...(canReadEscalated ? [] : [sql`NOT ${escalatedInquiry(sql`current.record_id`)}`]),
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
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
            ${escalatedInquiry(sql`current.record_id`)} AS escalated,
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
      inquiry: parse(row),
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
}
