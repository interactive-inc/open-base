import { attachmentPreservationFields } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation"
import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"

export type AttachmentPreservationSnapshot = Pick<
  AttachmentPreservationEntity,
  | "id"
  | "attachmentId"
  | "sha256"
  | "kind"
  | "retainUntil"
  | "reason"
  | "actorAccountId"
  | "createdAt"
  | "auditEventId"
  | "revision"
  | "release"
  | "audit"
>

export function restoreAttachmentPreservationSnapshot(
  input: unknown,
): AttachmentPreservationSnapshot | Error {
  const preservation = AttachmentPreservationEntity.create(input)
  if (preservation instanceof Error) {
    return preservation
  }
  return Object.freeze({
    ...attachmentPreservationFields(preservation),
    audit: preservation.audit.bind(preservation),
  })
}
