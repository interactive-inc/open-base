import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import type { RegulationDocument } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"

export class RegulationAttachmentAdapter {
  constructor(private readonly c: Context) {}
  async documents(
    input: Readonly<{ added: readonly RegulationDocument[]; accountId: string; now: Date }>,
  ) {
    const evidence = new SystemAttachmentEvidence(this.c)
    const prepared = await evidence.prepare({
      attachmentIds: input.added.map((document) => document.attachment_id),
      ownerAccountId: input.accountId,
      linkedAttachmentIds: new Set(),
      expected: input.added.map((document) => ({
        id: document.attachment_id,
        sha256: document.sha256,
        fileName: document.file_name,
        contentType: document.content_type,
        byteSize: document.byte_size,
      })),
      at: input.now,
    })
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable")
        return "regulation_document_unavailable" as const
      return "regulation_document_invalid" as const
    }
    return [...prepared.guards, ...prepared.effects]
  }
}
