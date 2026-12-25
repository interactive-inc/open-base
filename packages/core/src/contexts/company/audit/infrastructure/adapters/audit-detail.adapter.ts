import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"
import { AuditEventSourceAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-event-source.adapter"
import { AuditTextAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-text.adapter"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"

const storedJsonSchema = z
  .string()
  .refine((value) => {
    try {
      JSON.parse(value)

      return true
    } catch {
      return false
    }
  })
  .nullable()

const rowSchema = z.strictObject({
  id: z.number().int().safe(),
  event_id: z.string(),
  request_id: z.string(),
  actor_account_id: z
    .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
    .nullable(),
  actor_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .transform((value) => WorkforceIdValue.restore("employee", value))
    .nullable(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  outcome: z.enum(["succeeded", "denied", "failed"]),
  reason_code: z.string().nullable(),
  authorization_json: storedJsonSchema,
  before_json: storedJsonSchema,
  after_json: storedJsonSchema,
  metadata_json: storedJsonSchema,
  client_ip: z.string().nullable(),
  client_name: z.enum(["web", "cli", "api", "system"]),
  created_at: z.number().int().safe(),
})

type Props = Readonly<{ eventId: string }>

/** 監査の一件の全文を読む。書き出しも、同じ列と同じ行の形で全文へ戻す。 */
export class AuditDetailAdapter {
  static readonly textColumns = [
    "event_id",
    "request_id",
    "action",
    "target_type",
    "target_id",
    "outcome",
    "reason_code",
    "authorization_json",
    "before_json",
    "after_json",
    "metadata_json",
    "client_ip",
    "client_name",
  ] as const

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AuditEventDetailValue | null> {
    const text = new AuditTextAdapter(this.c)

    const loaded = await toD1Statement(
      this.c.env.DB,
      sql`SELECT ${text.layoutColumns(AuditDetailAdapter.textColumns)}
       FROM ${new AuditEventSourceAdapter(this.c).table} WHERE event_id = ${props.eventId} LIMIT 1`,
    ).all()

    if (!loaded.success) {
      throw new Error("audit detail query did not succeed")
    }

    if (loaded.results.length === 0) {
      return null
    }

    const rows = await text.load({
      layouts: [text.toLayout(loaded.results[0], AuditDetailAdapter.textColumns)],
      columns: AuditDetailAdapter.textColumns,
      ascending: false,
    })

    return this.toDetail(rows[0])
  }

  toDetail(row: unknown): AuditEventDetailValue {
    const parsed = rowSchema.parse(row)

    return new AuditEventDetailValue({
      eventId: parsed.event_id,
      requestId: parsed.request_id,
      actorAccountId: parsed.actor_account_id,
      actorEmployeeId: parsed.actor_employee_id,
      action: parsed.action,
      targetType: parsed.target_type,
      targetId: parsed.target_id,
      outcome: parsed.outcome,
      reasonCode: parsed.reason_code,
      authorizationJson: parsed.authorization_json,
      beforeJson: parsed.before_json,
      afterJson: parsed.after_json,
      metadataJson: parsed.metadata_json,
      clientIp: parsed.client_ip,
      clientName: parsed.client_name,
      createdAt: parsed.created_at,
    })
  }
}
