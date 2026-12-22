import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type {
  SystemClockContext,
  SystemD1Context,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachments/attachment-bytes.value"
import type { StartSystemProcedureTask } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { ProcedureKey } from "@open-base/core/system/workflow/lib/cases/procedure-key"
import type { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"
import type { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"

/** 所有元の取得資格・原文と、外部で解決した判断資格を明示的に受け取る。 */
export type RecordPreservationSubmissionContext = SystemD1Context &
  SystemDatabaseContext &
  SystemAttachmentStorageContext &
  SystemAttachmentScanContext &
  SystemClockContext &
  Readonly<{
    source: Readonly<{
      ownerContext: string
      recordKind: string
      recordId: string
      sourceNamespace: string
      authorize: () => Promise<Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }> | Error>
      capture: () => Promise<
        | Readonly<{
            source: PreservedRecordSourceValue
            content: AttachmentBytes
            actorAccountId: string
            sourceAuthorizationRef: unknown
            assertions: ReadonlyArray<D1PreparedStatement>
          }>
        | Error
      >
    }>
    prepareTask: (
      input: Readonly<{
        procedureKey: ProcedureKey
        proposal: RecordPreservationProposalValue
        applicantAccountId: AccountId
        at: Date
      }>,
    ) => Promise<
      | Readonly<{
          definition: Readonly<{ key: string; revision: number }>
          resolved: Readonly<{
            task: StartSystemProcedureTask
            guards: ReadonlyArray<D1PreparedStatement>
          }>
        }>
      | Error
    >
  }>
