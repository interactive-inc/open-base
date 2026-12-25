import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentContentValue } from "@open-base/core/system/attachment/domain/values/attachment-content.value"
import type { AttachmentKekValue } from "@open-base/core/system/attachment/domain/values/attachment-kek.value"
import { AttachmentScanStateValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-state.value"
import type { AttachmentStatus } from "@open-base/core/system/attachment/domain/values/attachment-status.value"

type Props = Readonly<{
  id: string
  ownerAccountId: string
  objectKey: string
  status: AttachmentStatus
  contentType: string
  byteSize: number
  fileName: string
  plaintextSha256: string
  wrappedDek: string | null
  wrappedDekIv: string | null
  contentIv: string
  kekVersion: number
  createdAt: Date
  linkedAt: Date | null
  erasedAt: Date | null
  scanState: AttachmentScanStateValue["value"]
  scanReasonCode: string | null
  scannedAt: Date | null
}>

/** 検査器が返す理由の符号の書式。検査器の内部の文言や検出名をそのまま残さない。 */
const REASON_CODE_PATTERN = /^[a-z0-9_.-]{1,64}$/

/** 預かった添付。本体の所在と鍵、業務の記録への紐付け、内容の検査の状態を持つ。 */
export class AttachmentEntity {
  readonly id: Props["id"]
  readonly ownerAccountId: Props["ownerAccountId"]
  readonly objectKey: Props["objectKey"]
  readonly status: Props["status"]
  readonly contentType: Props["contentType"]
  readonly byteSize: Props["byteSize"]
  readonly fileName: Props["fileName"]
  readonly plaintextSha256: Props["plaintextSha256"]
  readonly wrappedDek: Props["wrappedDek"]
  readonly wrappedDekIv: Props["wrappedDekIv"]
  readonly contentIv: Props["contentIv"]
  readonly kekVersion: Props["kekVersion"]
  readonly createdAt: Props["createdAt"]
  readonly linkedAt: Props["linkedAt"]
  readonly erasedAt: Props["erasedAt"]
  readonly scanState: Props["scanState"]
  readonly scanReasonCode: Props["scanReasonCode"]
  readonly scannedAt: Props["scannedAt"]

  constructor(props: Props) {
    this.id = props.id
    this.ownerAccountId = props.ownerAccountId
    this.objectKey = props.objectKey
    this.status = props.status
    this.contentType = props.contentType
    this.byteSize = props.byteSize
    this.fileName = props.fileName
    this.plaintextSha256 = props.plaintextSha256
    this.wrappedDek = props.wrappedDek
    this.wrappedDekIv = props.wrappedDekIv
    this.contentIv = props.contentIv
    this.kekVersion = props.kekVersion
    this.createdAt = props.createdAt
    this.linkedAt = props.linkedAt
    this.erasedAt = props.erasedAt
    this.scanState = props.scanState
    this.scanReasonCode = props.scanReasonCode
    this.scannedAt = props.scannedAt

    Object.freeze(this)
  }

  /**
   * 本体を書く前に予約する。この順にすると、本体だけがあって行の無い添付は生まれない。
   * `scanState` は、検査を構成しない配備だけが unscanned にする。
   */
  static reserve(
    props: Readonly<{
      id: string
      ownerAccountId: string
      content: AttachmentContentValue
      encrypted: Omit<Awaited<ReturnType<AttachmentKekValue["encrypt"]>>, "ciphertext">
      scanState: "pending" | "unscanned"
      at: Date
    }>,
  ): AttachmentEntity {
    return new AttachmentEntity({
      id: props.id,
      ownerAccountId: props.ownerAccountId,
      objectKey: `att/${props.id}`,
      status: "uploading",
      contentType: props.content.contentType,
      byteSize: props.content.byteSize,
      fileName: props.content.fileName,
      plaintextSha256: props.encrypted.plaintextSha256,
      wrappedDek: props.encrypted.wrappedDek,
      wrappedDekIv: props.encrypted.wrappedDekIv,
      contentIv: props.encrypted.contentIv,
      kekVersion: props.encrypted.kekVersion,
      createdAt: props.at,
      linkedAt: null,
      erasedAt: null,
      scanState: props.scanState,
      scanReasonCode: null,
      scannedAt: props.scanState === "pending" ? null : props.at,
    })
  }

  /** 本体を書き終えた。 */
  completeUpload(): AttachmentEntity {
    return new AttachmentEntity({ ...this, status: "pending" })
  }

  link(at: Date): AttachmentEntity {
    return new AttachmentEntity({ ...this, status: "linked", linkedAt: at })
  }

  /** 鍵を捨てる。本体が残っていても、もう復号できない。 */
  erase(at: Date): AttachmentEntity {
    return new AttachmentEntity({
      ...this,
      status: "erased",
      wrappedDek: null,
      wrappedDekIv: null,
      erasedAt: at,
    })
  }

  /** 検査の状態を進める。検査をやり直すときは、前の理由と時刻を消す。 */
  moveScan(
    to: Props["scanState"],
    reasonCode: string | null,
    at: Date,
  ): AttachmentEntity | SystemAttachmentError {
    if (!new AttachmentScanStateValue({ value: this.scanState }).canTransitionTo(to)) {
      return new SystemAttachmentError(
        "validation",
        "attachment_scan_transition_invalid",
        `添付の検査の状態を ${this.scanState} から ${to} へ変えられません`,
      )
    }

    if (to === "pending") {
      return new AttachmentEntity({
        ...this,
        scanState: to,
        scanReasonCode: null,
        scannedAt: null,
      })
    }

    return new AttachmentEntity({
      ...this,
      scanState: to,
      scanReasonCode:
        reasonCode === null || REASON_CODE_PATTERN.test(reasonCode) ? reasonCode : "unrecognized",
      scannedAt: at,
    })
  }

  /** 全ての項目が同じか。鍵は預けるたびに変わるので、別の添付とは一致しない。 */
  equals(other: AttachmentEntity): boolean {
    return JSON.stringify(this) === JSON.stringify(other)
  }
}
