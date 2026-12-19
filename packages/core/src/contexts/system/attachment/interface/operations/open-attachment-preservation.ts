import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"

export type AttachmentPreservationPort = Pick<
  AttachmentPreservationRepository,
  "find" | "findMany" | "prepareWrite"
>

export function openAttachmentPreservation(
  ...args: ConstructorParameters<typeof AttachmentPreservationRepository>
): AttachmentPreservationPort {
  const target = new AttachmentPreservationRepository(...args)
  return Object.freeze({
    find: target.find.bind(target),
    findMany: target.findMany.bind(target),
    prepareWrite: target.prepareWrite.bind(target),
  })
}
