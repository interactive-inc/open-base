import { createContext } from "@open-base/core/lib/database/execution-context"
import { SystemIdentityLoginAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-identity-login.adapter"

/** activeなIdentity bindingとSystem Accountだけを一つのlogin snapshotとして読む。 */
export function findSystemIdentityLogin(
  context: ConstructorParameters<typeof SystemIdentityLoginAdapter>[0],
  ...input: Parameters<SystemIdentityLoginAdapter["find"]>
): ReturnType<SystemIdentityLoginAdapter["find"]> {
  return new SystemIdentityLoginAdapter(createContext(context)).find(...input)
}
