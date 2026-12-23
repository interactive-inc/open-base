import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemAttachmentRow } from "@open-base/core/database/schema/system/attachment"

/**
 * 復号した内容・鍵・メタデータと紐付け状態を、開示監査のtransactionへ固定する。
 * 内容の検査が clean か unscanned でない添付も、内容が変わった時と同じく拒否する。
 */
export class RequireAttachmentContent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(attachment: SystemAttachmentRow, at: Date): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_attachments WHERE id = ${attachment.id} AND owner_account_id = ${attachment.ownerAccountId} AND object_key = ${attachment.objectKey}
        AND status = 'linked' AND ${attachment.status} = 'linked' AND file_name = ${attachment.fileName} AND content_type = ${attachment.contentType} AND byte_size = ${attachment.byteSize}
        AND plaintext_sha256 = ${attachment.plaintextSha256} AND wrapped_dek = ${attachment.wrappedDek} AND wrapped_dek_iv = ${attachment.wrappedDekIv} AND content_iv = ${attachment.contentIv}
        AND kek_version = ${attachment.kekVersion} AND created_at = ${attachment.createdAt.getTime()} AND created_at <= ${at.getTime()}
        AND linked_at = ${attachment.linkedAt?.getTime() ?? null} AND linked_at <= ${at.getTime()} AND erased_at IS NULL
        AND EXISTS (SELECT 1 FROM system_attachment_scans scan WHERE scan.attachment_id = system_attachments.id
          AND scan.state IN ('clean', 'unscanned'))
    ) THEN 1 ELSE json_extract('{}','attachment_read_content_changed') END`,
    )
  }
}
