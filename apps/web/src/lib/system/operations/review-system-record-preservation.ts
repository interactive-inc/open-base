import { createContext } from "@open-base/core/lib/database/execution-context"
import { ReviewRecordPreservationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/review-record-preservation.adapter"

/** 記録保全の判断対象と原文を現在の資格で開示し、返却前に開示監査を確定する。 */
export function reviewSystemRecordPreservation(
  ...input: Parameters<ReviewRecordPreservationAdapter["execute"]>
): ReturnType<ReviewRecordPreservationAdapter["execute"]> {
  return new ReviewRecordPreservationAdapter(createContext(input[0])).execute(...input)
}
