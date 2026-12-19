import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"

export type AttachmentLookupPort = Pick<AttachmentAdapter, "findById">

export function openAttachmentLookup(
  ...args: ConstructorParameters<typeof AttachmentAdapter>
): AttachmentLookupPort {
  const target = new AttachmentAdapter(...args)
  return Object.freeze({
    findById: target.findById.bind(target),
  })
}
