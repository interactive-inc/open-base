import { createContext } from "@open-base/core/lib/database/execution-context"
import { DecideRecordRetirementAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/decide-record-retirement.adapter"

/** 記録撤去の申請へ人の肯定・否定判断を記録する。 */
export function decideSystemRecordRetirement(
  ...input: Parameters<DecideRecordRetirementAdapter["execute"]>
): ReturnType<DecideRecordRetirementAdapter["execute"]> {
  return new DecideRecordRetirementAdapter(createContext(input[0])).execute(...input)
}
