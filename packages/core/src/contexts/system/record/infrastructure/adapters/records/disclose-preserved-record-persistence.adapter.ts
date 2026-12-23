import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { RequireAttachmentContent } from "@open-base/core/system/attachment/interface/queries/require-attachment-content"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { z } from "zod"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import type { AttachmentProof } from "@open-base/core/system/attachment/domain/values/attachments/attachment-proof.value"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

type OperationOptions = Readonly<{
  assertions: readonly [D1PreparedStatement, ...D1PreparedStatement[]]
}>

/** 現在の開示資格と本文を固定し、開示監査を保存する。 */
export class DisclosePreservedRecordPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      findRecord: this.findRecord.bind(this, options),
      findPolicy: this.findPolicy.bind(this, options),
      prepareGuards: this.prepareGuards.bind(this, options),
      revalidate: this.revalidate.bind(this),
      write: this.write.bind(this, options),
    })
  }

  async findRecord(options: OperationOptions, id: string) {
    if (options.assertions.length === 0) {
      return new Error("record authorization is required")
    }

    return new PreservedRecordRepository(this.c).find(options, id)
  }
  findPolicy(options: OperationOptions, id: string) {
    return new PreservedRecordDisclosurePolicyRepository(this.c).findCurrent(options, id)
  }
  prepareGuards(
    options: OperationOptions,
    input: Readonly<{
      policy: PreservedRecordDisclosurePolicyEntity
      request: unknown
      attachment: AttachmentProof
      at: Date
    }>,
  ) {
    const request = z
      .strictObject({
        recordId: z.uuid(),
        accountId: z.string(),
        action: z.enum(["read", "export"]),
        purpose: z.string(),
        at: z.date(),
      })
      .safeParse(input.request)

    if (!request.success) {
      return request.error
    }

    const guards = new PreservedRecordDisclosurePolicyRepository(this.c).prepareDisclosureGuard(
      options,
      input.policy,
      input.request,
    )

    if (guards instanceof Error) {
      return guards
    }

    const timed = toD1Statement(
      this.c.env.DB,
      sql`WITH evaluation AS (
      SELECT max(${input.at.getTime()},CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at
    ) SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_record_disclosure_policies p, json_each(p.snapshot_json,'$.grants') g
      WHERE p.id=${input.policy.id} AND p.revision=${input.policy.revision} AND json_extract(p.snapshot_json,'$.status')='active'
        AND round((julianday(json_extract(p.snapshot_json,'$.publishedAt'))-2440587.5)*86400000) <= (SELECT at FROM evaluation)
        AND json_extract(g.value,'$.accountId')=${request.data.accountId}
        AND EXISTS(SELECT 1 FROM json_each(g.value,'$.actions') a WHERE a.value=${request.data.action})
        AND EXISTS(SELECT 1 FROM json_each(g.value,'$.purposes') u WHERE u.value=${request.data.purpose})
        AND round((julianday(json_extract(g.value,'$.validFrom'))-2440587.5)*86400000) <= (SELECT at FROM evaluation)
        AND (json_type(g.value,'$.validUntil')='null' OR round((julianday(json_extract(g.value,'$.validUntil'))-2440587.5)*86400000) > (SELECT at FROM evaluation))
    ) THEN 1 ELSE json_extract('{}','record_disclosure_period_changed') END`,
    )

    return Object.freeze([
      ...guards,
      timed,
      new RequireAttachmentContent(this.c).prepare(input.attachment, input.at),
    ])
  }

  /** 添付原文への変換後にも、開示時に固定した条件が現在も有効か確認する。 */
  async revalidate(guards: ReadonlyArray<D1PreparedStatement>): Promise<true | Error> {
    if (guards.length === 0) {
      return new Error("record disclosure guards required")
    }

    try {
      const checked = await this.c.env.DB.batch([...guards])

      if (checked.length !== guards.length || checked.some((result) => !result.success)) {
        return new Error("record disclosure conditions changed")
      }

      return true
    } catch (cause) {
      return new Error("record disclosure conditions changed", { cause })
    }
  }

  async write(
    options: OperationOptions,
    input: Readonly<{
      policy: PreservedRecordDisclosurePolicyEntity
      request: unknown
      attachment: AttachmentProof
      audit: SystemAuditEventProps
      at: Date
    }>,
  ) {
    const guards = this.prepareGuards(options, input)

    if (guards instanceof Error) {
      return guards
    }

    return new SystemAuditWriter(this.c).append(input.audit, guards)
  }
}
