import { SystemIdentityAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/identity/system-identity-attachment.adapter"

export type SystemIdentityAttachmentPort = Pick<
  SystemIdentityAttachmentAdapter,
  "canAttach" | "prepare"
>

export function openSystemIdentityAttachment(
  ...args: ConstructorParameters<typeof SystemIdentityAttachmentAdapter>
): SystemIdentityAttachmentPort {
  const target = new SystemIdentityAttachmentAdapter(...args)
  return Object.freeze({
    canAttach: target.canAttach.bind(target),
    prepare: target.prepare.bind(target),
  })
}
