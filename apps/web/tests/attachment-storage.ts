import { createContext } from "@open-base/core/lib/database/create-context"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { storeTestAttachment } from "@tests/system/store-test-attachment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"

/** 試験の添付の保存先と鍵。`env` を入口の試験に渡すと、`store` で預けた本体を、結んだ記録から取り出せる。 */
export function createAttachmentStorage() {
  const bucket = new SystemAttachmentTestBucket()
  const env = {
    ATTACHMENTS: bucket as unknown as R2Bucket,
    ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
  }

  /** 本体ごと預け、記録に結ぶときの形で返す。 */
  const store = async (
    db: D1Database,
    props: {
      ownerAccountId: string
      name: string
      content: string
      at: Date
      contentType?: string
    },
  ) => {
    const stored = await storeTestAttachment(createContext(db), {
      storage: { env: { ...env, ATTACHMENT_SCAN_NOT_CONFIGURED: "true" } },
      ownerAccountId: props.ownerAccountId,
      fileName: props.name,
      contentType: props.contentType ?? "application/pdf",
      content: new TextEncoder().encode(props.content),
      now: props.at,
    })
    if (stored instanceof Error) {
      throw stored
    }
    return {
      attachment_id: stored.id,
      sha256: stored.plaintextSha256,
      file_name: stored.fileName,
      content_type: stored.contentType,
      byte_size: stored.byteSize,
    }
  }

  return { bucket, env, store }
}
