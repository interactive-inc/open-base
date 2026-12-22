import { createContext } from "@open-base/core/lib/database/execution-context"
import { WithdrawRecordPreservationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/withdraw-record-preservation.adapter"

/** 判断前の記録保全申請を申請者が取り下げる。 */
export function withdrawSystemRecordPreservation(
  ...input: Parameters<WithdrawRecordPreservationAdapter["execute"]>
): ReturnType<WithdrawRecordPreservationAdapter["execute"]> {
  return new WithdrawRecordPreservationAdapter(createContext(input[0])).execute(...input)
}
