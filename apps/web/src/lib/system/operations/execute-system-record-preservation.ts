import { createContext } from "@open-base/core/lib/database/execution-context"
import { ExecuteRecordPreservationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/execute-record-preservation.adapter"

/** 承認済みの記録保全を原記録の再検査後に一回だけ確定する。 */
export function executeSystemRecordPreservation(
  ...input: Parameters<ExecuteRecordPreservationAdapter["execute"]>
): ReturnType<ExecuteRecordPreservationAdapter["execute"]> {
  return new ExecuteRecordPreservationAdapter(createContext(input[0])).execute(...input)
}
