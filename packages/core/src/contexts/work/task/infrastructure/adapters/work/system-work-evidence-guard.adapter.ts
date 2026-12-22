import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { taskEvidence } from "@open-base/core/database/schema/work/task/tasks"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AttachmentProof } from "@open-base/core/system/attachment/domain/values/attachments/attachment-proof.value"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

/** 復号した証拠の全メタデータと作業への紐付けを、開示監査と同じtransactionで照合する。 */
export class SystemWorkEvidenceGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async verify(
    statements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<SystemWorkItemError | null> {
    try {
      const checked = await this.c.env.DB.batch([...statements])

      if (checked.length !== statements.length || checked.some((item) => !item.success)) {
        return new SystemWorkItemError("unavailable")
      }

      return null
    } catch (cause) {
      if (cause instanceof Error && /work_item_(read|evidence)_changed/.test(cause.message)) {
        return new SystemWorkItemError("not_found", cause)
      }

      return new SystemWorkItemError("unavailable", cause)
    }
  }

  prepare(
    input: Readonly<{ workItemId: string; attachment: AttachmentProof; now: Date }>,
  ): D1PreparedStatement {
    const row = input.attachment
    const workItemId = input.workItemId
    const createdAt = row.createdAt.getTime()
    const linkedAt = row.linkedAt?.getTime() ?? null
    const now = input.now.getTime()

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_attachments attachment JOIN ${taskEvidence} claim ON claim.attachment_id=attachment.id
      WHERE claim.work_item_id=${workItemId} AND claim.plaintext_sha256=${row.plaintextSha256} AND attachment.id=${row.id} AND attachment.owner_account_id=${row.ownerAccountId}
        AND attachment.status='linked' AND attachment.plaintext_sha256=${row.plaintextSha256} AND attachment.file_name=${row.fileName}
        AND attachment.content_type=${row.contentType} AND attachment.byte_size=${row.byteSize} AND attachment.object_key=${row.objectKey}
        AND attachment.wrapped_dek=${row.wrappedDek} AND attachment.wrapped_dek_iv=${row.wrappedDekIv} AND attachment.content_iv=${row.contentIv}
        AND attachment.kek_version=${row.kekVersion} AND attachment.created_at=${createdAt} AND attachment.created_at<=${now}
        AND attachment.linked_at=${linkedAt} AND attachment.linked_at<=${now} AND attachment.erased_at IS NULL)
      THEN 1 ELSE json_extract('{}','work_item_evidence_changed') END AS ok`,
    )
  }
}
