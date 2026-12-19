import type { SystemAttachmentStorageContext } from "@/contexts/system/identity/configuration/system-context"
import type {
  SystemClockContext,
  SystemD1Context,
  SystemDatabaseContext,
} from "@/lib/database/execution-context"
import type { AttachmentBytes } from "@/contexts/system/attachments/domain/definitions/attachments/attachment-bytes.definition"
import type { StartSystemProcedureTask } from "@/contexts/system/workflow/domain/policies/decision-task.policy"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"
import type { ProcedureKey } from "@/contexts/system/workflow/domain/schemas/workflow/procedure-key.schema"
import type { PreservedRecordSourceValue } from "@/contexts/system/records/domain/values/records/preserved-record-source.value"
import type { RecordPreservationProposalValue } from "@/contexts/system/records/domain/values/records/record-preservation-proposal.value"

/** 所有元の取得資格・原文と、外部で解決した判断資格を明示的に受け取る。 */
export type RecordPreservationSubmissionContext = SystemD1Context &
  SystemDatabaseContext &
  SystemAttachmentStorageContext &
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
