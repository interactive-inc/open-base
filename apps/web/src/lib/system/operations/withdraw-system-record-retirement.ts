import { createContext } from "@open-base/core/lib/database/execution-context"
import { WithdrawRecordRetirementAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/withdraw-record-retirement.adapter"

/** 判断前の記録撤去申請を申請者が取り下げる。 */
export function withdrawSystemRecordRetirement(
  ...input: Parameters<WithdrawRecordRetirementAdapter["execute"]>
): ReturnType<WithdrawRecordRetirementAdapter["execute"]> {
  return new WithdrawRecordRetirementAdapter(createContext(input[0])).execute(...input)
}
