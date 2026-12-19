/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export function prepareLinkRecordAttachment(database: D1Database): D1PreparedStatement {
  return database.prepare(`UPDATE system_attachments SET status = 'linked', linked_at = ?1
        WHERE id = ?2 AND status = 'pending' AND owner_account_id = ?3
          AND plaintext_sha256 = ?4 AND content_type IN ('application/vnd.record-preservation+json', 'application/vnd.record-preservation+binary')
          AND wrapped_dek IS NOT NULL AND created_at <= ?1
          AND id = ?5 AND owner_account_id = ?6 AND object_key = ?7
          AND file_name = ?8 AND content_type = ?9 AND byte_size = ?10
          AND plaintext_sha256 = ?11 AND wrapped_dek = ?12 AND wrapped_dek_iv = ?13
          AND content_iv = ?14 AND kek_version = ?15 AND created_at = ?16
          AND linked_at IS NULL AND erased_at IS NULL AND ?17 = 'pending'`)
}
