import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentContentScanner } from "@open-base/core/system/attachment/domain/services/attachment-content-scanner.service"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { AttachmentContentValue } from "@open-base/core/system/attachment/domain/values/attachment-content.value"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentScanSettingValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-setting.value"
import type { AttachmentInspectionAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-inspection.adapter"
import type { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import type { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"

type Deps = Readonly<{
  attachments: AttachmentRepository
  objects: AttachmentObjectAdapter
  inspection: AttachmentInspectionAdapter
}>

/** 配備の添付の保存先、鍵を包む鍵、検査器。保存先と鍵が未設定なら添付を扱わない。 */
type AttachmentStorage = Readonly<{
  var?: Readonly<{ attachmentScanner?: AttachmentContentScanner }>
  env: Readonly<{
    ATTACHMENTS?: R2Bucket
    ATTACHMENT_KEKS?: string
    ATTACHMENT_SCAN_NOT_CONFIGURED?: string
  }>
}>

type Props = Readonly<{
  storage: AttachmentStorage
  ownerAccountId: string
  fileName: string
  contentType: string
  content: AttachmentBytes
  now: Date
}>

/**
 * 添付を暗号化して預かる。行の予約、本体の書き込み、予約の確定の順に進め、予約と確定の両方で、預けた本人が今も有効な
 * ことを確かめる。途中で止まった添付は `uploading` のまま残り、掃除が本体ごと回収する。
 * 検査の結果を残せなければ、検査は pending のままになり、取り出しと紐付けを拒否する。
 */
export class StoreAttachment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentEntity | Error> {
    const content = AttachmentContentValue.create({
      contentType: props.contentType,
      byteSize: props.content.byteLength,
      fileName: props.fileName,
    })

    if (content instanceof Error) {
      return content
    }

    const setting = AttachmentScanSettingValue.create(
      props.storage.env.ATTACHMENT_SCAN_NOT_CONFIGURED,
    )

    if (setting instanceof Error) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_scan_setting_invalid",
        "添付の検査の設定が不正です",
        { cause: setting },
      )
    }

    const registry = AttachmentKekRegistryValue.fromEnv(props.storage.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const encrypted = await registry.current().encrypt(props.content)
    const scanner = props.storage.var?.attachmentScanner

    const reserved = await this.deps.attachments.saveUpload(
      null,
      AttachmentEntity.reserve({
        id: this.c.var.uuid(),
        ownerAccountId: props.ownerAccountId,
        content,
        encrypted,
        scanState: scanner === undefined && setting.notConfigured ? "unscanned" : "pending",
        at: props.now,
      }),
    )

    if (reserved instanceof Error) {
      return reserved
    }

    const stored = await this.deps.objects.put(
      props.storage,
      reserved.objectKey,
      encrypted.ciphertext,
    )

    if (stored instanceof Error) {
      return stored
    }

    const uploaded = await this.deps.attachments.saveUpload(reserved, reserved.completeUpload())

    if (uploaded instanceof Error || scanner === undefined) {
      return uploaded
    }

    const inspected = await this.deps.inspection.execute({
      scanner,
      attachment: uploaded,
      content: props.content,
      at: props.now,
    })

    const recorded =
      inspected instanceof Error ? inspected : await this.deps.attachments.save(uploaded, inspected)

    return recorded instanceof Error ? uploaded : recorded
  }
}
