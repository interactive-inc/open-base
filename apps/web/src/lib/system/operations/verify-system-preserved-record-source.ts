import { createContext } from "@open-base/core/lib/database/execution-context"
import { VerifyPreservedRecordSourceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-source.adapter"

/** 現在の開示資格で保全本文を復号・監査し、期待する原記録の内容と来歴を照合する。 */
export function verifySystemPreservedRecordSource(
  ...input: Parameters<VerifyPreservedRecordSourceAdapter["execute"]>
): ReturnType<VerifyPreservedRecordSourceAdapter["execute"]> {
  return new VerifyPreservedRecordSourceAdapter(createContext(input[0])).execute(...input)
}
