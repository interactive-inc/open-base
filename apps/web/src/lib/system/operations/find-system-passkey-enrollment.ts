import { createContext, type SystemD1Context } from "@open-base/core/lib/database/execution-context"
import {
  SystemPasskeyEnrollmentAdapter,
  type SystemPasskeyEnrollmentTarget,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"
import { hashSystemPasskeyEnrollmentToken } from "@open-base/core/system/identity/lib/auth/hash-system-passkey-enrollment-token"

/** 招待tokenが今使えるなら、その対象を返す。 */
export async function findSystemPasskeyEnrollment(
  context: SystemD1Context,
  input: Readonly<{ token: string; now: Date }>,
): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
  const tokenHash = await hashSystemPasskeyEnrollmentToken(input.token)
  if (tokenHash === null || tokenHash instanceof Error) return tokenHash
  return await new SystemPasskeyEnrollmentAdapter(createContext(context)).findUsable(
    tokenHash,
    input.now,
  )
}
