import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"

type Props = Readonly<{
  attachment: AttachmentEntity
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
}>

/** 添付の本体を保存先から読み、復号して、預かった時の内容と同じことを確かめて返す。 */
export class AttachmentContentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentBytes | Error> {
    if (props.attachment.wrappedDek === null || props.attachment.wrappedDekIv === null) {
      return new SystemAttachmentError("not_found", "attachment_erased", "この添付は消去済みです")
    }

    const registry = AttachmentKekRegistryValue.fromEnv(props.storage.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const kek = registry.resolve(props.attachment.kekVersion)

    if (kek instanceof Error) {
      return kek
    }

    const ciphertext = await new AttachmentObjectAdapter(this.c).get(
      props.storage,
      props.attachment.objectKey,
    )

    if (ciphertext instanceof Error) {
      return ciphertext
    }

    return kek.decrypt(ciphertext, {
      wrappedDek: props.attachment.wrappedDek,
      wrappedDekIv: props.attachment.wrappedDekIv,
      contentIv: props.attachment.contentIv,
      plaintextSha256: props.attachment.plaintextSha256,
      byteSize: props.attachment.byteSize,
    })
  }
}
