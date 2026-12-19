import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { prepareAttachmentContentReadGuard } from "@open-base/core/system/attachment/interface/operations/prepare-attachment-content-read-guard"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { PreparePreservedRecordExportPeriodGuardAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/prepare-preserved-record-export-period-guard.adapter"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import type { AttachmentProof } from "@open-base/core/system/attachment/interface/ports/attachment-proof"
import { PreservedRecordDisclosureDeniedError } from "@open-base/core/system/record/domain/errors"
import { PreparePreservedRecordDossierAuthorizationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/prepare-preserved-record-dossier-authorization.adapter"
import { PreparePreservedRecordDossierAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/prepare-preserved-record-dossier.adapter"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

type Context = SystemD1Context &
  Readonly<{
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

  async prepare(recordId: string, at: Date) {
    const authorization = await new PreparePreservedRecordDossierAuthorizationAdapter(
      this.c,
    ).prepare(at)
    if (authorization instanceof Error) return authorization
    const assertions = authorization.assertions(at)
    if (assertions instanceof Error) return assertions
    const context = { env: this.c.env, assertions }
    const record = await new PreservedRecordRepository(context).find(recordId)
    if (record instanceof Error) return record
    if (record === null) return new PreservedRecordDisclosureDeniedError()
    const policy = await new PreservedRecordDisclosurePolicyRepository(context).findCurrent(
      record.snapshot.disclosurePolicyId,
    )
    if (policy instanceof Error) return policy
    const request = {
      recordId,
      accountId: this.c.authentication.accountId,
      action: "export",
      purpose: this.c.purpose,
      at,
    }
    if (policy === null || !policy.permits(request))
      return new PreservedRecordDisclosureDeniedError()
    const dossier = await new PreparePreservedRecordDossierAdapter(context).prepare({
      record,
      accountId: this.c.authentication.accountId,
      permissionKeys: authorization.permissionKeys,
      at,
      auditDisclosure: authorization.auditDisclosure,
    })
    if (dossier instanceof Error) return dossier
    return { record, policy, request, dossier, authorization }
  }

  async write(
    input: Readonly<{
      prepared: Prepared
      attachment: AttachmentProof
      audit: SystemAuditEventProps
      at: Date
    }>,
  ) {
    const authorization = await new PreparePreservedRecordDossierAuthorizationAdapter(
      this.c,
    ).prepare(input.at)
    if (authorization instanceof Error) return authorization
    const current = authorization.assertions(input.at)
    const original = input.prepared.authorization.assertions(input.at)
    if (current instanceof Error || original instanceof Error)
      return new Error("record dossier authorization changed")
    const request = { ...input.prepared.request, at: input.at }
    if (!input.prepared.policy.permits(request)) return new PreservedRecordDisclosureDeniedError()
    const context = { env: this.c.env, assertions: [...original, ...current] }
    const policyGuards = new PreservedRecordDisclosurePolicyRepository(
      context,
    ).prepareDisclosureGuard(input.prepared.policy, request)
    if (policyGuards instanceof Error) return policyGuards
    const periodGuard = new PreparePreservedRecordExportPeriodGuardAdapter(this.c).prepare({
      policy: input.prepared.policy,
      accountId: request.accountId,
      purpose: request.purpose,
      at: input.at,
    })
    const guards = [
      ...policyGuards,
      periodGuard,
      ...input.prepared.dossier.guards(input.at),
      prepareAttachmentContentReadGuard(this.c, input.attachment, input.at),
    ]
    return openAuditWriter(context).append(input.audit, guards, guards)
  }
}
