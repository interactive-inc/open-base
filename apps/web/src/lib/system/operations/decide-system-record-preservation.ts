import { createContext } from "@open-base/core/lib/database/execution-context"
import { DecideRecordPreservationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/decide-record-preservation.adapter"

/** 記録保全の申請へ人の肯定・否定判断を記録する。 */
export function decideSystemRecordPreservation(
  ...input: Parameters<DecideRecordPreservationAdapter["execute"]>
): ReturnType<DecideRecordPreservationAdapter["execute"]> {
  return new DecideRecordPreservationAdapter(createContext(input[0])).execute(...input)
}
