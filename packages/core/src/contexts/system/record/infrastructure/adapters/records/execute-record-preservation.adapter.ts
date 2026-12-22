import { OpenAuthorizedFinalization } from "@open-base/core/system/record/interface/operations/open-authorized-finalization"
import { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { restoreExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { PreservedRecordAuthorizationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/preserved-record-authorization.adapter"
import { z } from "zod"
import { createExecutionAuthorizationId } from "@open-base/core/system/workflow/lib/cases/execution-authorization-id"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordPreservationExecutionError } from "@open-base/core/system/record/application/records/errors"
import { recordPreservationIntentSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { FinalizePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/finalize-preserved-record-persistence.adapter"
import { FinalizePreservedRecord } from "@open-base/core/system/record/application/records/finalize-preserved-record"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

/** 原記録の再検査と、承認時点・実行時点の判断資格を外部から受け取る。 */
type OperationOptions = Context &
  SystemAttachmentStorageContext &
  Readonly<{
    source: Readonly<{
      ownerContext: string
      recordKind: string
      recordId: string
      sourceNamespace: string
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

type Command = Readonly<{
  authentication: SystemReadAuthentication
  number: number
  proposalDigest: string
}>

type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  number: number
  proposalDigest: string
}>

/** 承認済みの原記録を、現在の資格と原本一致を条件に一回だけ確定する。 */
export class ExecuteRecordPreservationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    try {
      return await this.finalize(props.options, props)
    } catch (cause) {
      return new RecordPreservationExecutionError("unavailable", { cause })
    }
  }

  private async finalize(options: OperationOptions, input: Command) {
    if (
      !z
        .string()
        .regex(/^\S{1,255}$/)
        .safeParse(options.source.sourceNamespace).success
    ) {
      return new RecordPreservationExecutionError("unavailable")
    }

    if (
      !z.number().int().positive().safe().safeParse(input.number).success ||
      !z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .safeParse(input.proposalDigest).success
    ) {
      return new RecordPreservationExecutionError("invalid")
    }

    const authentication = input.authentication
    const at = options.var.now()
    const recordAuthorization = new PreservedRecordAuthorizationAdapter(this.c)

    const proof = await recordAuthorization.authorize({
      action: "preserve",
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      return new RecordPreservationExecutionError("unavailable")
    }

    if (proof === null) {
      return new RecordPreservationExecutionError("forbidden")
    }

    const technical = proof.assertions(at)

    if (technical instanceof Error || technical[0] === undefined) {
      return new RecordPreservationExecutionError("forbidden")
    }

    const proposal = await new OpenSystemProposals(this.c)
      .withVisibility({ visibleCompletionOperationKeys: ["system.record.preserve"] })
      .findByNumber(input.number)

    if (proposal instanceof Error) {
      return new RecordPreservationExecutionError("unavailable")
    }

    if (proposal === null) {
      return new RecordPreservationExecutionError("not_found")
    }

    if (proposal.digest !== input.proposalDigest) {
      return new RecordPreservationExecutionError("conflict")
    }

    const intent = recordPreservationIntentSchema.safeParse(JSON.parse(proposal.bodyJson))
    const value = await RecordPreservationProposalValue.restore(JSON.parse(proposal.bodyJson))

    if (!intent.success || value instanceof Error) {
      return new RecordPreservationExecutionError("unavailable")
    }

    if (intent.data.actorAccountId !== authentication.accountId) {
      return new RecordPreservationExecutionError("forbidden")
    }

    const source = PreservedRecordSourceValue.create(intent.data.source)

    if (source instanceof Error) {
      return new RecordPreservationExecutionError("unavailable")
    }

    if (
      source.recordId !== options.source.recordId ||
      source.ownerContext !== options.source.ownerContext ||
      source.recordKind !== options.source.recordKind ||
      source.sourceNamespace !== options.source.sourceNamespace
    ) {
      return new RecordPreservationExecutionError("forbidden")
    }

    const current = await options.source.revalidate(source)

    if (current instanceof Error || current.assertions.length === 0) {
      return new RecordPreservationExecutionError("conflict")
    }

    const authorization = restoreExecutionAuthorizationSnapshot({
      id: await createExecutionAuthorizationId("record-preservation", proposal.caseId),
      caseId: proposal.caseId,
      operationKey: "system.record.preserve",
      proposalDigest: proposal.digest,
      grantedToAccountId: authentication.accountId,
      grantedAt: at,
      expiresAt: new Date(at.getTime() + 60_000),
      usedAt: null,
    })

    if (authorization instanceof Error) {
      return new RecordPreservationExecutionError("unavailable")
    }

    const assertions: readonly [D1PreparedStatement, ...D1PreparedStatement[]] = [
      technical[0],
      ...technical.slice(1),
      ...current.assertions,
    ]

    if (proposal.status === "executed") {
      const existing = await new FinalizePreservedRecordPersistenceAdapter(this.c).findExecuted(
        {
          assertions,
          authorization,
          executionGuards: [technical[0]],
        },
        value,
      )

      if (existing === null || existing instanceof Error) {
        return new RecordPreservationExecutionError("conflict")
      }

      return { record_id: existing.id, finalized_at: existing.finalizedAt }
    }

    if (proposal.status !== "approved") {
      return new RecordPreservationExecutionError("conflict")
    }

    const finalization = value.toFinalization({
      uuid: this.c.var.uuid,
      actorAccountId: authentication.accountId,
      at,
    })

    if (finalization instanceof Error) {
      return new RecordPreservationExecutionError("conflict")
    }

    const qualification = await options.prepareExecution({
      applicationId: proposal.number,
      caseId: proposal.caseId,
      seriesId: proposal.seriesId,
      proposal: value,
      executorAccountId: authentication.accountId,
      executedAt: at,
    })

    if (qualification instanceof Error || qualification[0] === undefined) {
      return new RecordPreservationExecutionError("forbidden")
    }

    const completed = await new FinalizePreservedRecord(this.c, {
      persistence: new OpenAuthorizedFinalization(this.c, {
        assertions,
        authorization,
        executionGuards: [qualification[0], ...qualification.slice(1)],
      }),

      verifier: new VerifyPreservedRecordContentAdapter(this.c),
    }).execute({ ...finalization, storage: { env: options.env } })

    if (completed instanceof Error) {
      return new RecordPreservationExecutionError("conflict")
    }

    return { record_id: completed.id, finalized_at: completed.finalizedAt }
  }
}
