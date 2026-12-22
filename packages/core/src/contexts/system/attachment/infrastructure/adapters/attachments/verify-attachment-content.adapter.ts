import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { SystemAttachmentRow } from "@open-base/core/database/schema/system/attachment/system-attachment"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-object.adapter"
import { AttachmentKekRegistry } from "@open-base/core/system/attachment/lib/encryption/attachment-kek-registry"
import { decryptAttachment } from "@open-base/core/system/attachment/lib/encryption/decrypt-attachment"
import { toSha256Hex } from "@open-base/core/system/attachment/lib/encryption/to-sha256-hex"

type OperationOptions = SystemAttachmentStorageContext

type Props = Readonly<{
  options: OperationOptions
  attachment: SystemAttachmentRow
  expectedStatus: "pending" | "linked"
}>

/** 添付実体を復号し、固定されたメタデータと照合する。呼出側が閲覧資格と保存・開示時の再検査を担う。 */
export class VerifyAttachmentContentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  forStorage(options: OperationOptions) {
    return Object.freeze({
      execute: (props: Omit<Props, "options">) => this.execute({ ...props, options }),
    })
  }

  async execute(props: Props) {
    if (
      props.attachment.status !== props.expectedStatus ||
      props.attachment.erasedAt !== null ||
      props.attachment.wrappedDek === null ||
      props.attachment.wrappedDekIv === null
    ) {
      return new Error("attachment content is unavailable")
    }

    const registry = AttachmentKekRegistry.fromEnv(props.options.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const key = registry.resolve(props.attachment.kekVersion)

    if (key instanceof Error) {
      return key
    }

    const ciphertext = await new AttachmentObjectAdapter(this.c).get(
      props.options,
      props.attachment.objectKey,
    )

    if (ciphertext instanceof Error) {
      return ciphertext
    }

    const content = await decryptAttachment(
      ciphertext,
      {
        wrappedDek: props.attachment.wrappedDek,
        wrappedDekIv: props.attachment.wrappedDekIv,
        contentIv: props.attachment.contentIv,
        kekVersion: props.attachment.kekVersion,
      },
      key,
    )

    if (content instanceof Error) {
      return content
    }

    if (
      content.byteLength !== props.attachment.byteSize ||
      (await toSha256Hex(content)) !== props.attachment.plaintextSha256
    ) {
      return new Error("attachment content digest or size does not match")
    }

    return content
  }
}
