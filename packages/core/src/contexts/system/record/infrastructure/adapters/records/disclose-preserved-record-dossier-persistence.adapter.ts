import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { RequireAttachmentContent } from "@open-base/core/system/attachment/interface/queries/require-attachment-content"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { BuildPreservedRecordExportPeriodGuardAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/build-preserved-record-export-period-guard.adapter"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import type { AttachmentProof } from "@open-base/core/system/attachment/domain/values/attachments/attachment-proof.value"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import { AuthorizePreservedRecordDossierAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/authorize-preserved-record-dossier.adapter"
import { AssemblePreservedRecordDossierAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/assemble-preserved-record-dossier.adapter"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

type OperationOptions = Readonly<{
  authentication: SystemReadAuthentication
  purpose: string
}>
type Prepared = Exclude<
  Awaited<ReturnType<DisclosePreservedRecordDossierPersistenceAdapter["prepare"]>>,
  Error
>

/** 一括出力の資格と履歴を読み、最終再検査・原文固定・開示監査を同じtransactionで確定する。 */
export class DisclosePreservedRecordDossierPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      prepare: this.prepare.bind(this, options),
      write: this.write.bind(this, options),
    })
  }

  async prepare(options: OperationOptions, recordId: string, at: Date) {
    const authorization = await new AuthorizePreservedRecordDossierAdapter(this.c).authorize(
      options,
      at,
    )

    if (authorization instanceof Error) {
      return authorization
    }

    const assertions = authorization.assertions(at)

    if (assertions instanceof Error) {
      return assertions
    }

    const context = { assertions }
    const record = await new PreservedRecordRepository(this.c).find(context, recordId)

    if (record instanceof Error) {
      return record
    }

    if (record === null) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const policy = await new PreservedRecordDisclosurePolicyRepository(this.c).findCurrent(
      context,
      record.disclosurePolicyId,
    )

    if (policy instanceof Error) {
      return policy
    }

    const request = {
      recordId,
      accountId: options.authentication.accountId,
      action: "export",
      purpose: options.purpose,
      at,
    }

    if (policy === null || !policy.permits(request)) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const dossier = await new AssemblePreservedRecordDossierAdapter(this.c).assemble(context, {
      record,
      accountId: options.authentication.accountId,
      permissionKeys: authorization.permissionKeys,
      at,
      auditDisclosure: authorization.auditDisclosure,
    })

    if (dossier instanceof Error) {
      return dossier
    }

    return { record, policy, request, dossier, authorization }
  }

  async write(
    options: OperationOptions,
    input: Readonly<{
      prepared: Prepared
      attachment: AttachmentProof
      audit: SystemAuditEventProps
      at: Date
    }>,
  ) {
    const authorization = await new AuthorizePreservedRecordDossierAdapter(this.c).authorize(
      options,
      input.at,
    )

    if (authorization instanceof Error) {
      return authorization
    }

    const current = authorization.assertions(input.at)
    const original = input.prepared.authorization.assertions(input.at)

    if (current instanceof Error || original instanceof Error) {
      return new Error("record dossier authorization changed")
    }

    const request = { ...input.prepared.request, at: input.at }

    if (!input.prepared.policy.permits(request)) {
      return new PreservedRecordDisclosureDeniedError()
    }

    const context = { assertions: [...original, ...current] }

    const policyGuards = new PreservedRecordDisclosurePolicyRepository(
      this.c,
    ).prepareDisclosureGuard(context, input.prepared.policy, request)

    if (policyGuards instanceof Error) {
      return policyGuards
    }

    const periodGuard = new BuildPreservedRecordExportPeriodGuardAdapter(this.c).build({
      policy: input.prepared.policy,
      accountId: request.accountId,
      purpose: request.purpose,
      at: input.at,
    })

    const guards = [
      ...policyGuards,
      periodGuard,
      ...input.prepared.dossier.guards(input.at),
      new RequireAttachmentContent(this.c).prepare(input.attachment, input.at),
    ]

    return new SystemAuditWriter(this.c).append(input.audit, guards, guards)
  }
}
