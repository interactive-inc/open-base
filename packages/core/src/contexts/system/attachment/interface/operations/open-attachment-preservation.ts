import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"

export type AttachmentPreservationPort = Readonly<{
  readonly find: ReturnType<AttachmentPreservationRepository["withAuthorization"]>["find"]
  readonly findMany: ReturnType<AttachmentPreservationRepository["withAuthorization"]>["findMany"]
  readonly prepareWrite: ReturnType<
    AttachmentPreservationRepository["withAuthorization"]
  >["prepareWrite"]
}>

export const OpenAttachmentPreservation: new (c: Context) => {
  readonly withAuthorization: AttachmentPreservationRepository["withAuthorization"]
} = AttachmentPreservationRepository
