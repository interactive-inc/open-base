import { createContext } from "@open-base/core/lib/database/execution-context"
import { ReadSystemIdentityByEmail } from "@open-base/core/system/identity/interface/queries/read-system-identity-by-email"

/** verified emailを持つactive System Identityを検索する。 */
export function findSystemIdentityByEmail(
  context: ConstructorParameters<typeof ReadSystemIdentityByEmail>[0],
  ...input: Parameters<ReadSystemIdentityByEmail["execute"]>
): ReturnType<ReadSystemIdentityByEmail["execute"]> {
  return new ReadSystemIdentityByEmail(createContext(context)).execute(...input)
}
