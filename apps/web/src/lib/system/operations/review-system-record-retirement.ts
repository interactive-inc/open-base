import { createContext } from "@open-base/core/lib/database/execution-context"
import { ReviewRecordRetirementAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/review-record-retirement.adapter"

/** 固定した撤去計画と検査結果を現在の判断資格で開示し、開示前に監査を確定する。 */
export function reviewSystemRecordRetirement(
  ...input: Parameters<ReviewRecordRetirementAdapter["execute"]>
): ReturnType<ReviewRecordRetirementAdapter["execute"]> {
  return new ReviewRecordRetirementAdapter(createContext(input[0])).execute(...input)
}
