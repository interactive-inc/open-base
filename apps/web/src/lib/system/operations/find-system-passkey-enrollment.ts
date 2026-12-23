import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import {
  SystemPasskeyEnrollment,
  type SystemPasskeyEnrollmentTarget,
} from "@open-base/core/system/identity/interface/operations/system-passkey-enrollment"
import { hashSystemPasskeyEnrollmentToken } from "@open-base/core/system/identity/lib/auth/hash-system-passkey-enrollment-token"

/** 招待tokenが今使えるなら、その対象を返す。 */
export async function findSystemPasskeyEnrollment(
  context: SystemD1Context,
  input: Readonly<{ token: string; now: Date }>,
): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
  const tokenHash = await hashSystemPasskeyEnrollmentToken(input.token)
  if (tokenHash === null || tokenHash instanceof Error) {
    return tokenHash
  }
  return await new SystemPasskeyEnrollment(createContext(context)).findUsable(tokenHash, input.now)
}
