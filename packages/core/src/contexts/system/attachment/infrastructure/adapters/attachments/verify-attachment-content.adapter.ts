import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { SystemAttachmentRow } from "@open-base/core/database/schema/system/attachment/system-attachment"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-object.adapter"
import { AttachmentKekRegistry } from "@open-base/core/system/attachment/lib/encryption/attachment-kek-registry"
import { decryptAttachment } from "@open-base/core/system/attachment/lib/encryption/decrypt-attachment"
import { toSha256Hex } from "@open-base/core/system/attachment/lib/encryption/to-sha256-hex"

type OperationOptions = SystemAttachmentStorageContext

/** 添付実体を復号し、固定されたメタデータと照合する。呼出側が閲覧資格と保存・開示時の再検査を担う。 */
export class VerifyAttachmentContentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  forStorage(options: OperationOptions) {
    return Object.freeze({ execute: this.execute.bind(this, options) })
  }

  async execute(
    options: OperationOptions,
    attachment: SystemAttachmentRow,
    expectedStatus: "pending" | "linked",
  ) {
    if (
      attachment.status !== expectedStatus ||
      attachment.erasedAt !== null ||
      attachment.wrappedDek === null ||
      attachment.wrappedDekIv === null
    )
      return new Error("attachment content is unavailable")
    const registry = AttachmentKekRegistry.fromEnv(options.env.ATTACHMENT_KEKS)
    if (registry instanceof Error) return registry
    const key = registry.resolve(attachment.kekVersion)
    if (key instanceof Error) return key
    const ciphertext = await new AttachmentObjectAdapter(this.c).get(options, attachment.objectKey)
    if (ciphertext instanceof Error) return ciphertext
    const content = await decryptAttachment(
      ciphertext,
      {
        wrappedDek: attachment.wrappedDek,
        wrappedDekIv: attachment.wrappedDekIv,
        contentIv: attachment.contentIv,
        kekVersion: attachment.kekVersion,
      },
      key,
    )
    if (content instanceof Error) return content
    if (
      content.byteLength !== attachment.byteSize ||
      (await toSha256Hex(content)) !== attachment.plaintextSha256
    )
      return new Error("attachment content digest or size does not match")
    return content
  }
}
