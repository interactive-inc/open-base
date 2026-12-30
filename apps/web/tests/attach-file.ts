import { insertPendingAttachment } from "@tests/system/insert-pending-attachment.test-support"

type File = Readonly<{ attachment_id: string; sha256: string }>

/**
 * 預けて内容の検査も終えた、まだどの記録にも結び付いていない添付を置き、台帳が指す形で返す。
 * 記録には預けた本人だけが付けられるので、記録する人のAccountを渡す。
 */
export async function attachFile(
  db: D1Database,
  owner: Readonly<{ accountId: string; at: Date }>,
  file: File = {
    attachment_id: crypto.randomUUID(),
    sha256: (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", ""),
  },
): Promise<File> {
  await insertPendingAttachment(db, {
    id: file.attachment_id,
    ownerAccountId: owner.accountId,
    fileName: "original.pdf",
    plaintextSha256: file.sha256,
    at: owner.at,
  })
  return file
}
