type Props = Readonly<{
  id: string
  ownerAccountId: string
  fileName: string
  plaintextSha256: string
  at: Date
}>

/** 内容の検査を終え、紐付けを待つ添付の行を一つ置く。本体は置かない。 */
export async function insertPendingAttachment(db: D1Database, props: Props): Promise<void> {
  await db
    .prepare(
      `INSERT INTO system_attachments
         (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,
          wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at,scan_state,scanned_at)
       VALUES (?1,?2,'att/' || ?1,'pending','application/pdf',100,?3,?4,
         'test-key','test-key-iv','test-content-iv',1,?5,'clean',?5)`,
    )
    .bind(props.id, props.ownerAccountId, props.fileName, props.plaintextSha256, props.at.getTime())
    .run()
}
