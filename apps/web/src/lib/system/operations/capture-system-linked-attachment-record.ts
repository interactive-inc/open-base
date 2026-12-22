import { createContext } from "@open-base/core/lib/database/execution-context"
import { CaptureLinkedAttachmentRecordAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/capture-linked-attachment-record.adapter"

/** 所有業務の参照資格・関連行の検査を受け取り、添付メタデータと本体を保全候補へ固定する。 */
export function captureSystemLinkedAttachmentRecord(
  ...input: Parameters<CaptureLinkedAttachmentRecordAdapter["prepare"]>
): ReturnType<CaptureLinkedAttachmentRecordAdapter["prepare"]> {
  return new CaptureLinkedAttachmentRecordAdapter(createContext(input[0])).prepare(...input)
}
