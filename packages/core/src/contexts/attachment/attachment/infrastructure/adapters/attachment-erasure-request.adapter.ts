import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentErasureError } from "@open-base/core/attachment/attachment/application/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/attachment/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentKeyDestructionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-key-destruction.adapter"
import { SystemAuditActionValue } from "@open-base/core/audit/audit/domain/values/system-audit-action.value"
import { sql, type SQL } from "drizzle-orm"

type PreparedAttachmentErasureRequest = Readonly<{
  body: AttachmentErasureRequestValue["body"]
  startGuards: ReadonlyArray<D1PreparedStatement>
}>

/** 消去の申請の本文と、案件の作成と同じtransactionで確かめる検査・申請の監査を用意する。申請できる人は入口が確かめる。 */
export class AttachmentErasureRequestAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async build(
    props: Readonly<{ requestId: string; scope: unknown; reason: string }>,
  ): Promise<PreparedAttachmentErasureRequest | AttachmentErasureError> {
    const access = this.c.var.revisions.access
    const scope = AttachmentErasureRequestValue.parseScope(props.scope)

    if (scope === null) {
      return new AttachmentErasureError("invalid")
    }

    const targets = await new AttachmentKeyDestructionAdapter(this.c).findTargets(scope, access.now)

    if (targets instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: targets })
    }

    if (targets.erasable.length === 0) {
      if (targets.preserved.length > 0) {
        return new AttachmentErasureError("preserved")
      }

      if (targets.erased.length > 0) {
        return new AttachmentErasureError("already_erased")
      }

      return new AttachmentErasureError("not_found")
    }

    const noOpenErasure = this.noOpenErasure(targets.erasable)
    const isFree = await this.holds(noOpenErasure)

    if (isFree instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: isFree })
    }

    if (!isFree) {
      return new AttachmentErasureError("duplicate")
    }

    const request = AttachmentErasureRequestValue.create({
      requestId: props.requestId,
      scope,
      reason: props.reason,
      requestedByAccountId: access.accountId,
      requestedAt: access.now.toISOString(),
      targetAttachmentIds: targets.erasable,
      preservedAttachmentIds: targets.preserved,
    })

    if (request instanceof Error) {
      return new AttachmentErasureError("invalid", { cause: request })
    }

    return {
      body: request.body,
      startGuards: [
        ...access.guards,
        toD1Statement(
          this.c.env.DB,
          abortUnless({
            database: this.c.var.database,
            condition: noOpenErasure,
            reason: "attachment_erasure_duplicate",
          }),
        ),
        ...access.audit({
          targetType: "system:attachment-erasure",
          targetId: request.body.requestId,
          action: new SystemAuditActionValue({ name: "systemAttachmentErasureRequested" }).value,
          after: request.body,
        }),
      ],
    }
  }

  /** 判断待ちか承認済みの消去の案件が、同じ添付を含まないこと。二重に申請させない。 */
  private noOpenErasure(attachmentIds: ReadonlyArray<string>): SQL {
    return sql`NOT EXISTS (SELECT 1
      FROM system_proposals proposal
      JOIN system_proposal_cases association ON association.proposal_id = proposal.id
      JOIN system_cases workflow_case ON workflow_case.id = association.case_id
      JOIN json_each(json_extract(proposal.body_json, '$.targetAttachmentIds')) target
      WHERE workflow_case.status IN ('pending', 'approved')
        AND json_extract(proposal.body_json, '$.operation') = ${AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY}
        AND target.value IN (SELECT value FROM json_each(${JSON.stringify(attachmentIds)})))`
  }

  private async holds(condition: SQL): Promise<boolean | Error> {
    try {
      const statement = toD1Statement(this.c.env.DB, sql`SELECT ${condition} AS holds`)

      return (await statement.first<number>("holds")) === 1
    } catch (cause) {
      return new Error("failed to inspect open attachment erasures", { cause })
    }
  }
}
