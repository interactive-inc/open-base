import { SystemProvisionedIdentityAdapter } from "@open-base/core/system/identity/infrastructure/adapters/identity/system-provisioned-identity.adapter"

export type SystemProvisionedIdentityPort = Pick<
  SystemProvisionedIdentityAdapter,
  "find" | "prepareTargetGuard" | "prepareUpdate"
>

export function openSystemProvisionedIdentity(
  ...args: ConstructorParameters<typeof SystemProvisionedIdentityAdapter>
): SystemProvisionedIdentityPort {
  const target = new SystemProvisionedIdentityAdapter(...args)
  return Object.freeze({
    find: target.find.bind(target),
    prepareTargetGuard: target.prepareTargetGuard.bind(target),
    prepareUpdate: target.prepareUpdate.bind(target),
  })
}
