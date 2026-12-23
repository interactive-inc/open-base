import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import type { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"

export class RegulationAttachmentAdapter {
  constructor(private readonly c: Context) {}
  async documents(
    input: Readonly<{ added: RegulationChangeValue["documents"]; accountId: string; now: Date }>,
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
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable") {
        return new UnavailableError("regulation_document_unavailable", undefined, {
          cause: prepared,
        })
      }

      return new ConflictError("regulation_document_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
