import { VerifyAttachmentContentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/verify-attachment-content.adapter"

export type VerifyAttachmentContentPort = Pick<VerifyAttachmentContentAdapter, "execute">

export function openVerifyAttachmentContent(
  ...args: ConstructorParameters<typeof VerifyAttachmentContentAdapter>
): VerifyAttachmentContentPort {
  const target = new VerifyAttachmentContentAdapter(...args)
  return Object.freeze({
    execute: target.execute.bind(target),
  })
}
