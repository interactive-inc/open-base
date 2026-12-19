import { PrepareAttachmentContentReadGuardAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/prepare-attachment-content-read-guard.adapter"

export function prepareAttachmentContentReadGuard(
  context: ConstructorParameters<typeof PrepareAttachmentContentReadGuardAdapter>[0],
  ...input: Parameters<PrepareAttachmentContentReadGuardAdapter["prepare"]>
): ReturnType<PrepareAttachmentContentReadGuardAdapter["prepare"]> {
  return new PrepareAttachmentContentReadGuardAdapter(context).prepare(...input)
}
