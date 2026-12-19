import { SystemAccountProvisioningAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/identity/system-account-provisioning.adapter"

export type SystemAccountProvisioningPort = Pick<
  SystemAccountProvisioningAdapter,
  "canGrantInitialRole" | "prepare"
>

export function openSystemAccountProvisioning(
  ...args: ConstructorParameters<typeof SystemAccountProvisioningAdapter>
): SystemAccountProvisioningPort {
  const target = new SystemAccountProvisioningAdapter(...args)
  return Object.freeze({
    canGrantInitialRole: target.canGrantInitialRole.bind(target),
    prepare: target.prepare.bind(target),
  })
}
