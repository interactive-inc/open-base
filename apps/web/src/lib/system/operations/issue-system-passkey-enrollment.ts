import { createContext } from "@open-base/core/lib/database/create-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { IdentityId } from "@open-base/core/system/identity/lib/authentication/identity-id"
import {
  SystemPasskeyEnrollmentAdapter,
  type SystemPasskeyEnrollmentReason,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/system-passkey-enrollment.adapter"

/**
 * 既存のパスキーIdentityへ招待を発行する。作成直後の登録と、パスキーを失くしたときの再登録に使う。
 * Accountが無効、またはパスキーIdentityが無ければ "no_identity" を返す。
 */
export async function issueSystemPasskeyEnrollment(
  context: SystemD1Context,
  input: Readonly<{
    accountId: AccountId
    reason: Exclude<SystemPasskeyEnrollmentReason, "bootstrap">
    issuedByAccountId: AccountId | null
    now: Date
    lifetimeMilliseconds?: number
  }>,
): Promise<
  Readonly<{ token: string; expiresAt: Date; identityId: IdentityId }> | "no_identity" | Error
> {
  const enrollmentAdapter = new SystemPasskeyEnrollmentAdapter(createContext(context))
  const target = await enrollmentAdapter.findTarget(input.accountId)
  if (target instanceof Error) {
    return target
  }
  if (target === null) {
    return "no_identity"
  }
  const prepared = await enrollmentAdapter.prepare({
    ...input,
    identityId: target.identityId,
  })
  if (prepared instanceof Error) {
    return prepared
  }
  try {
    const results = await context.env.DB.batch([...prepared.statements])
    if (results.some((result) => !result.success)) {
      return new Error("passkey enrollment issuance did not succeed")
    }
  } catch (caught) {
    return caught instanceof Error ? caught : new Error("failed to issue passkey enrollment")
  }
  return Object.freeze({
    token: prepared.token,
    expiresAt: prepared.expiresAt,
    identityId: target.identityId,
  })
}
