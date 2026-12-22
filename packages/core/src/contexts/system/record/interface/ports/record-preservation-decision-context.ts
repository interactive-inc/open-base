import type { RecordProcedureDecisionContext } from "@open-base/core/system/record/interface/ports/record-procedure-decision-context"

/** 共通の判断資格に、保全する原記録の識別を組み合わせる。 */
export type RecordPreservationDecisionContext = RecordProcedureDecisionContext &
  Readonly<{
    source: Readonly<{
      ownerContext: string
      recordKind: string
      recordId: string
      sourceNamespace: string
    }>
  }>
