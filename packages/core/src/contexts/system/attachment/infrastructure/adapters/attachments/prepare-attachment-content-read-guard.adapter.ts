import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAttachmentRow } from "@open-base/core/database/schema/system/attachment/system-attachment"

type Context = SystemD1Context

/**
 * 復号した内容・鍵・メタデータと紐付け状態を、開示監査のtransactionへ固定する。
 * 内容の検査が clean か unscanned でない添付も、内容が変わった時と同じく拒否する。
 */
export class PrepareAttachmentContentReadGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(
    attachment: SystemAttachmentRow,
    at: Date,
    expectedStatus: "pending" | "linked" = "linked",
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_attachments WHERE id = ${attachment.id} AND owner_account_id = ${attachment.ownerAccountId} AND object_key = ${attachment.objectKey}
        AND status = ${expectedStatus} AND ${attachment.status} = ${expectedStatus} AND file_name = ${attachment.fileName} AND content_type = ${attachment.contentType} AND byte_size = ${attachment.byteSize}
        AND plaintext_sha256 = ${attachment.plaintextSha256} AND wrapped_dek = ${attachment.wrappedDek} AND wrapped_dek_iv = ${attachment.wrappedDekIv} AND content_iv = ${attachment.contentIv}
        AND kek_version = ${attachment.kekVersion} AND created_at = ${attachment.createdAt.getTime()} AND created_at <= ${at.getTime()}
        AND ((${expectedStatus} = 'linked' AND linked_at = ${attachment.linkedAt?.getTime() ?? null} AND linked_at <= ${at.getTime()})
          OR (${expectedStatus} = 'pending' AND linked_at IS NULL)) AND erased_at IS NULL
        AND EXISTS (SELECT 1 FROM system_attachment_scans scan WHERE scan.attachment_id = system_attachments.id
          AND scan.state IN ('clean', 'unscanned'))
    ) THEN 1 ELSE json_extract('{}','attachment_read_content_changed') END`,
    )
  }
}
