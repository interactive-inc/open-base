import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/configuration/system-context"
import type { DisclosePreservedRecordDossierPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-dossier-persistence.adapter"
import { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { z } from "zod"

type Context = SystemDatabaseContext &
  SystemAttachmentStorageContext &
  Readonly<{
    accountId: string
    purpose: string
    now: () => Date
    persistence: DisclosePreservedRecordDossierPersistenceAdapter
  }>

/** 原文と確定根拠を揃え、最終認可と開示監査の成功後に一括出力する。 */
export class DisclosePreservedRecordDossier {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(recordId: string) {
    if (!z.uuid().safeParse(recordId).success) return new Error("invalid record identifier")
    const prepared = await this.c.persistence.prepare(recordId, this.c.now())
    if (prepared instanceof Error) return prepared
    const verified = await new VerifyPreservedRecordContentAdapter(this.c).execute(
      prepared.record,
      "linked",
    )
    if (verified instanceof Error) return verified
    const at = this.c.now()
    const audit = createAuditEvent({
      actorAccountId: this.c.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordDossierExported,
      targetType: "system:preserved-record",
      targetId: recordId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        action: "export",
        purpose: this.c.purpose,
        disclosurePolicyId: prepared.policy.snapshot.id,
        disclosurePolicyRevision: prepared.policy.snapshot.revision,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({
        contentDigest: prepared.record.source.props.contentDigest,
        caseId: prepared.dossier.history.execution.caseId,
        auditReceiptCount: prepared.dossier.history.auditReceipts.length,
      }),
      occurredAt: at,
    })
    if (audit instanceof Error) return audit
    const written = await this.c.persistence.write({
      prepared,
      attachment: verified.attachment,
      audit,
      at,
    })
    if (written instanceof Error) return written
    return Object.freeze({
      version: 1,
      exportedAt: at.toISOString(),
      exportAuditEventId: audit.eventId,
      source: prepared.record.source.props,
      contentBase64: toBase64(new Uint8Array(verified.payload.content.toBytes())),
      ...prepared.dossier.history,
    })
  }
}
