import { AttachmentScanStateValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-state.value"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"

type Props = Readonly<{
  attachmentId: string
  state: AttachmentScanStateValue["value"]
  revision: number
  reasonCode: string | null
  updatedAt: Date
}>

/** 検査器が返す理由の符号の書式。検査器の内部の文言や検出名をそのまま残さない。 */
const REASON_CODE_PATTERN = /^[a-z0-9_.-]{1,64}$/

/** 添付一つの内容の検査。版を一つずつ進め、結果と理由の符号を残す。 */
export class AttachmentScanEntity {
  readonly attachmentId: string
  readonly state: AttachmentScanStateValue["value"]
  readonly revision: number
  readonly reasonCode: string | null
  readonly updatedAt: Date

  constructor(props: Props) {
    this.attachmentId = props.attachmentId
    this.state = props.state
    this.revision = props.revision
    this.reasonCode = props.reasonCode
    this.updatedAt = props.updatedAt

    Object.freeze(this)
  }

  /** 次の状態へ進める。検査をやり直すときは前の理由を消し、更新の時刻は戻さない。 */
  transition(
    to: Props["state"],
    reasonCode: string | null,
    at: Date,
  ): AttachmentScanEntity | SystemAttachmentError {
    if (!new AttachmentScanStateValue({ value: this.state }).canTransitionTo(to)) {
      return new SystemAttachmentError(
        "validation",
        "attachment_scan_transition_invalid",
        `添付の検査の状態を ${this.state} から ${to} へ変えられません`,
      )
    }

    return new AttachmentScanEntity({
      attachmentId: this.attachmentId,
      state: to,
      revision: this.revision + 1,
      reasonCode: to === "pending" ? null : this.normalizeReasonCode(reasonCode),
      updatedAt: at.getTime() < this.updatedAt.getTime() ? this.updatedAt : at,
    })
  }

  private normalizeReasonCode(value: string | null): string | null {
    if (value === null) {
      return null
    }

    return REASON_CODE_PATTERN.test(value) ? value : "unrecognized"
  }
}
