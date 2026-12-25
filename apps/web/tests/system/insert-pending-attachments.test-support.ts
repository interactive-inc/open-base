type Props = Readonly<{ count: number; ownerAccountId: string; at: Date }>

/** 紐付けを待つ添付をまとめて置き、業務の記録に書く形で、識別子の順に返す。本体は置かない。 */
export async function insertPendingAttachments(db: D1Database, props: Props) {
  const prefix = crypto.randomUUID().slice(0, 24)
  const attachments = Array.from({ length: props.count }, (_, index) => ({
    attachment_id: `${prefix}${String(index).padStart(12, "0")}`,
    sha256: index.toString(16).padStart(64, "0"),
    file_name: `file-${index}.pdf`,
    content_type: "application/pdf",
    byte_size: 100,
  }))

  await db
    .prepare(
      `INSERT INTO system_attachments
         (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,
          wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at,scan_state,scanned_at)
       SELECT value->>'$.attachment_id',?1,'att/' || (value->>'$.attachment_id'),'pending',value->>'$.content_type',
         value->>'$.byte_size',value->>'$.file_name',value->>'$.sha256','test-key','test-key-iv','test-content-iv',1,
         ?2,'clean',?2
       FROM json_each(?3)`,
    )
    .bind(props.ownerAccountId, props.at.getTime(), JSON.stringify(attachments))
    .run()

  return attachments
}
