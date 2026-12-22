import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { JournalEntryEntity } from "@open-base/core/accounting/journal/domain/entities/journal-entry.entity"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"

/** 仕訳に新しく結ぶ証憑を、記録する本人のSystemの添付として確かめて紐付ける。 */
export class JournalEvidenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(entry: JournalEntryEntity) {
    if (entry.addedEvidence.length === 0) {
      return []
    }

    const prepared = await new SystemAttachmentEvidence(this.c).prepare({
      attachmentIds: entry.addedEvidence.map((item) => item.attachment_id),
      ownerAccountId: this.c.var.revisions.access.accountId,
      linkedAttachmentIds: new Set(),
      expected: entry.addedEvidence.map((item) => ({
        id: item.attachment_id,
        sha256: item.sha256,
        fileName: item.file_name,
        contentType: item.content_type,
        byteSize: item.byte_size,
      })),
      at: this.c.var.revisions.access.now,
    })

    if (prepared instanceof Error) {
      return prepared.kind === "unexpected" || prepared.kind === "unavailable"
        ? new UnavailableError("journal_evidence_unavailable", undefined, { cause: prepared })
        : new ConflictError("journal_evidence_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
