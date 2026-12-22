import { createContext } from "@open-base/core/lib/database/execution-context"
import { SubmitRecordPreservationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/submit-record-preservation.adapter"

/** 原記録の保全申請を承認手続きへ提出する。 */
export function submitSystemRecordPreservation(
  ...input: Parameters<SubmitRecordPreservationAdapter["execute"]>
): ReturnType<SubmitRecordPreservationAdapter["execute"]> {
  return new SubmitRecordPreservationAdapter(createContext(input[0])).execute(...input)
}
