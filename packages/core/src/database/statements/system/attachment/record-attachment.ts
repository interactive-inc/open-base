import { sql, type SQL } from "drizzle-orm"

type LinkRecordAttachment = Readonly<{
  linkedAt: number
  attachmentId: string
  ownerAccountId: string
  plaintextSha256: string
  verified: Readonly<{
    id: string
    ownerAccountId: string
    objectKey: string
    fileName: string
    contentType: string
    byteSize: number
    plaintextSha256: string
    wrappedDek: string | null
    wrappedDekIv: string | null
    contentIv: string
    kekVersion: number
    createdAt: number
    status: string
  }>
}>

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export function prepareLinkRecordAttachment(input: LinkRecordAttachment): SQL {
  const verified = input.verified
  return sql`UPDATE system_attachments SET status = 'linked', linked_at = ${input.linkedAt}
        WHERE id = ${input.attachmentId} AND status = 'pending' AND owner_account_id = ${input.ownerAccountId}
          AND plaintext_sha256 = ${input.plaintextSha256} AND content_type IN ('application/vnd.record-preservation+json', 'application/vnd.record-preservation+binary')
          AND wrapped_dek IS NOT NULL AND created_at <= ${input.linkedAt}
          AND id = ${verified.id} AND owner_account_id = ${verified.ownerAccountId} AND object_key = ${verified.objectKey}
          AND file_name = ${verified.fileName} AND content_type = ${verified.contentType} AND byte_size = ${verified.byteSize}
          AND plaintext_sha256 = ${verified.plaintextSha256} AND wrapped_dek = ${verified.wrappedDek} AND wrapped_dek_iv = ${verified.wrappedDekIv}
          AND content_iv = ${verified.contentIv} AND kek_version = ${verified.kekVersion} AND created_at = ${verified.createdAt}
          AND linked_at IS NULL AND erased_at IS NULL AND ${verified.status} = 'pending'`
}
