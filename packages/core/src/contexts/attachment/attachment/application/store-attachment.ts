import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import type { AttachmentContentScanner } from "@open-base/core/attachment/attachment/domain/services/attachment-content-scanner.service"
import { AttachmentContentValue } from "@open-base/core/attachment/attachment/domain/values/attachment-content.value"
import { AttachmentKekRegistryValue } from "@open-base/core/attachment/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentScanSettingValue } from "@open-base/core/attachment/attachment/domain/values/attachment-scan-setting.value"
import type { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"
import type { AttachmentInspectionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-inspection.adapter"
import type { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"

type Deps = Readonly<{
  attachments: AttachmentRepository
  contents: AttachmentContentAdapter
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
  /** 送る側が先に申告した、本体の大きさ。 */
  byteSize: number
  /** 要求の本体や `Blob` のような、バイトの流れ（`type: "bytes"`）に限る。 */
  content: ReadableStream<Uint8Array>
  now: Date
}>

/**
 * 添付を暗号化して預かる。行の予約、本体の書き込み、予約の確定の順に進め、予約と確定の両方で、預けた本人が今も有効な
 * ことを確かめる。途中で止まった添付は `uploading` のまま残り、掃除が本体ごと回収する。
 * 検査は、書き終えた本体を読み直して行う。本体を読めないか結果を残せなければ、検査は pending のままになり、取り出しと
 * 紐付けを拒否する。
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
      byteSize: props.byteSize,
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

    const scanner = props.storage.var?.attachmentScanner

    const reserved = await this.deps.attachments.saveUpload(
      null,
      AttachmentEntity.reserve({
        id: this.c.var.uuid(),
        ownerAccountId: props.ownerAccountId,
        content,
        key: await registry.current().issue(),
        scanState: scanner === undefined && setting.notConfigured ? "unscanned" : "pending",
        at: props.now,
      }),
    )

    if (reserved instanceof Error) {
      return reserved
    }

    const plaintextSha256 = await this.deps.contents.write({
      attachment: reserved,
      storage: props.storage,
      content: props.content,
    })

    if (plaintextSha256 instanceof Error) {
      return plaintextSha256
    }

    const uploaded = await this.deps.attachments.saveUpload(
      reserved,
      reserved.completeUpload(plaintextSha256),
    )

    if (uploaded instanceof Error || scanner === undefined) {
      return uploaded
    }

    const inspected = await this.deps.inspection.execute({
      scanner,
      storage: props.storage,
      attachment: uploaded,
      at: props.now,
    })

    const recorded =
      inspected instanceof Error ? inspected : await this.deps.attachments.save(uploaded, inspected)

    return recorded instanceof Error ? uploaded : recorded
  }
}
