import type { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import type { DisclosePreservedRecordDossierPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-dossier-persistence.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { z } from "zod"

type Props = Readonly<{ recordId: string }>

/** 原文と確定根拠を揃え、最終認可と開示監査の成功後に一括出力する。 */
export class DisclosePreservedRecordDossier {
  constructor(
    private readonly c: Context,
    private readonly persistence: ReturnType<
      DisclosePreservedRecordDossierPersistenceAdapter["withAuthorization"]
    >,
    private readonly verifier: VerifyPreservedRecordContentAdapter,
    private readonly storage: SystemAttachmentStorageContext["env"],
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!z.uuid().safeParse(props.recordId).success) {
      return new Error("invalid record identifier")
    }

    const prepared = await this.persistence.prepare(props.recordId, this.c.var.now())

    if (prepared instanceof Error) {
      return prepared
    }

    const verified = await this.verifier.execute({
      options: { env: this.storage },
      record: prepared.record,
      expectedStatus: "linked",
    })

    if (verified instanceof Error) {
      return verified
    }

    const at = this.c.var.now()

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: prepared.request.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordDossierExported,
      targetType: "system:preserved-record",
      targetId: props.recordId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        action: "export",
        purpose: prepared.request.purpose,
        disclosurePolicyId: prepared.policy.id,
        disclosurePolicyRevision: prepared.policy.revision,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({
        contentDigest: prepared.record.source.contentDigest,
        caseId: prepared.dossier.history.execution.caseId,
        auditReceiptCount: prepared.dossier.history.auditReceipts.length,
      }),
      occurredAt: at,
    })

    if (audit instanceof Error) {
      return audit
    }

    const written = await this.persistence.write({
      prepared,
      attachment: verified.attachment,
      audit,
      at,
    })

    if (written instanceof Error) {
      return written
    }

    return Object.freeze({
      version: 1,
      exportedAt: at.toISOString(),
      exportAuditEventId: audit.eventId,
      source: prepared.record.source.fields(),
      contentBase64: toBase64(new Uint8Array(verified.payload.content.toBytes())),
      ...prepared.dossier.history,
    })
  }
}
