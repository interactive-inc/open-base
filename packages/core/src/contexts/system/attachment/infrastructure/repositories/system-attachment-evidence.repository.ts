import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"

const rowSchema = z.strictObject({
  id: z.string().min(1).max(64),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(255),
  byteSize: z.number().int().positive().safe(),
  ownerAccountId: z.string(),
  objectKey: z.string(),
  status: z.enum(["pending", "linked"]),
  wrappedDek: z.string(),
  wrappedDekIv: z.string(),
  contentIv: z.string(),
  kekVersion: z.number().int().positive(),
  createdAt: z.number().int(),
  linkedAt: z.number().int().nullable(),
  scan: z.string().nullable(),
})

export class SystemAttachmentEvidenceRepository {
  constructor(private readonly c: Context) {}
  async find(id: string) {
    const stored = await toD1Statement(
      this.c.env.DB,
      sql`SELECT id, owner_account_id AS ownerAccountId,
          object_key AS objectKey, status, plaintext_sha256 AS sha256, file_name AS fileName,
          content_type AS contentType, byte_size AS byteSize, wrapped_dek AS wrappedDek,
          wrapped_dek_iv AS wrappedDekIv, content_iv AS contentIv, kek_version AS kekVersion,
          created_at AS createdAt, linked_at AS linkedAt,
          (SELECT state FROM system_attachment_scans WHERE attachment_id = system_attachments.id) AS scan
          FROM system_attachments WHERE id = ${id}`,
    ).first()

    return stored === null ? null : rowSchema.safeParse(stored)
  }
  guard(attachment: z.infer<typeof rowSchema>) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_attachments WHERE id = ${attachment.id} AND owner_account_id = ${attachment.ownerAccountId} AND status = ${attachment.status}
            AND plaintext_sha256 = ${attachment.sha256} AND file_name = ${attachment.fileName} AND content_type = ${attachment.contentType} AND byte_size = ${attachment.byteSize}
            AND object_key = ${attachment.objectKey} AND wrapped_dek = ${attachment.wrappedDek} AND wrapped_dek_iv = ${attachment.wrappedDekIv} AND content_iv = ${attachment.contentIv}
            AND kek_version = ${attachment.kekVersion} AND created_at = ${attachment.createdAt} AND linked_at IS ${attachment.linkedAt} AND erased_at IS NULL
            AND EXISTS (SELECT 1 FROM system_attachment_scans scan WHERE scan.attachment_id = system_attachments.id
              AND scan.state IN ('clean', 'unscanned'))
          ) THEN 1 ELSE abs(-9223372036854775808) END`,
    )
  }
  link(id: string, at: Date) {
    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_attachments SET status = 'linked', linked_at = ${at.getTime()} WHERE id = ${id} AND status = 'pending'`,
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]
  }
}
