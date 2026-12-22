import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { FindPreservedRecordExecutionProofAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/find-preserved-record-execution-proof.adapter"

/** 当初の保全条件と一意の実行済み案件を読み、消費済み許可・提案版との対応を検証する。 */
export function findSystemPreservedRecordExecutionProof(
  options: Parameters<FindPreservedRecordExecutionProofAdapter["find"]>[0] & SystemD1Context,
  recordId: Parameters<FindPreservedRecordExecutionProofAdapter["find"]>[1],
): ReturnType<FindPreservedRecordExecutionProofAdapter["find"]> {
  return new FindPreservedRecordExecutionProofAdapter(createContext(options)).find(
    options,
    recordId,
  )
}
