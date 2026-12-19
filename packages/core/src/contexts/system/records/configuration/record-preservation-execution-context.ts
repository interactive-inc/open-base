import type { SystemAttachmentStorageContext } from "@/contexts/system/identity/configuration/system-context"
import type {
  SystemClockContext,
  SystemD1Context,
  SystemDatabaseContext,
} from "@/lib/database/execution-context"
import type { RecordPreservationSubmissionContext } from "@/contexts/system/records/configuration/record-preservation-submission-context"
import type { PreservedRecordSourceValue } from "@/contexts/system/records/domain/values/records/preserved-record-source.value"
import type { RecordPreservationProposalValue } from "@/contexts/system/records/domain/values/records/record-preservation-proposal.value"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"

/** 原記録の再検査と、承認時点・実行時点の判断資格を外部から受け取る。 */
export type RecordPreservationExecutionContext = SystemD1Context &
  SystemDatabaseContext &
  SystemAttachmentStorageContext &
  SystemClockContext &
  Readonly<{
    source: Pick<
      RecordPreservationSubmissionContext["source"],
      "ownerContext" | "recordKind" | "recordId" | "sourceNamespace"
    > &
      Readonly<{
        revalidate: (
          source: PreservedRecordSourceValue,
        ) => Promise<Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }> | Error>
      }>
    prepareExecution: (
      input: Readonly<{
        applicationId: number
        caseId: string
        seriesId: string
        proposal: RecordPreservationProposalValue
        executorAccountId: AccountId
        executedAt: Date
      }>,
    ) => Promise<ReadonlyArray<D1PreparedStatement> | Error>
  }>
