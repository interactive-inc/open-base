import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"

export type AttachmentPreservationSnapshot = Readonly<
  Pick<AttachmentPreservationEntity, "audit" | "snapshot">
>

export function restoreAttachmentPreservationSnapshot(
  ...input: Parameters<typeof AttachmentPreservationEntity.create>
) {
  const record = AttachmentPreservationEntity.create(...input)
  if (record instanceof Error) return record
  return Object.freeze({
    audit: record.audit.bind(record),
    snapshot: record.snapshot,
  } satisfies AttachmentPreservationSnapshot)
}
