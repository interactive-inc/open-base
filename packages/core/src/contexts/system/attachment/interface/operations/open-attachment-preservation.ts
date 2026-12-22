import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"

export const OpenAttachmentPreservation: new (c: Context) => {
  readonly withAuthorization: AttachmentPreservationRepository["withAuthorization"]
} = AttachmentPreservationRepository
