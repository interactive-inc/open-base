import { SystemIdentityByEmailAdapter } from "@open-base/core/system/identity/infrastructure/adapters/identity/system-identity-by-email.adapter"

export type SystemIdentityByEmailPort = Pick<SystemIdentityByEmailAdapter, "execute">

export function openSystemIdentityByEmail(
  ...args: ConstructorParameters<typeof SystemIdentityByEmailAdapter>
): SystemIdentityByEmailPort {
  const target = new SystemIdentityByEmailAdapter(...args)
  return Object.freeze({
    execute: target.execute.bind(target),
  })
}
