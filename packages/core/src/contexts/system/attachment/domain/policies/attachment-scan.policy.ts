import { ATTACHMENT_SCAN_REASON_CODE_PATTERN } from "@open-base/core/system/attachment/domain/catalogs/attachments/attachment-scan.catalog"
import {
  ATTACHMENT_SCAN_STATES,
  type AttachmentScanState,
} from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-scan.definition"

/** 添付の内容の検査の状態の規則。 */
export class AttachmentScanPolicy {
  private constructor() {}

  /** 取り出しと証拠としての紐付けを許す検査の状態。 */
  static isAccepted(state: AttachmentScanState): boolean {
    return state === "clean" || state === "unscanned"
  }

  static isState(value: string): value is AttachmentScanState {
    return ATTACHMENT_SCAN_STATES.some((state) => state === value)
  }

  /**
   * 検査の状態の遷移。pending から結果へ進み、failed と unscanned は検査をやり直すときだけ pending へ戻る。
   * clean と infected は変えない。
   */
  static canTransition(from: AttachmentScanState, to: AttachmentScanState): boolean {
    if (from === "pending")
      return to === "clean" || to === "infected" || to === "failed" || to === "unscanned"
    if (from === "failed" || from === "unscanned") return to === "pending"
    return false
  }

  /** 配備の設定を読む。"true" だけが検査を構成しない明示で、未設定、空、"false" は検査を求める。 */
  static parseNotConfigured(value: string | undefined): boolean | Error {
    if (value === undefined || value === "" || value === "false") return false
    if (value === "true") return true
    return new Error("invalid attachment scan setting")
  }

  /** 検査器が返した理由の符号を、決めた書式のときだけ残す。 */
  static normalizeReasonCode(value: string | undefined): string | null {
    if (value === undefined) return null
    return ATTACHMENT_SCAN_REASON_CODE_PATTERN.test(value) ? value : "unrecognized"
  }
}
