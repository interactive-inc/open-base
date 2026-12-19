import { SystemAccessTokenStateAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-access-token-state.adapter"

export type SystemAccessTokenStatePort = Pick<SystemAccessTokenStateAdapter, "resolve">

export function openSystemAccessTokenState(
  ...args: ConstructorParameters<typeof SystemAccessTokenStateAdapter>
): SystemAccessTokenStatePort {
  const target = new SystemAccessTokenStateAdapter(...args)
  return Object.freeze({
    resolve: target.resolve.bind(target),
  })
}
