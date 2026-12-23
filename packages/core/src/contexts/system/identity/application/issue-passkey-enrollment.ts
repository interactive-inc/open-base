import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotFoundError } from "@open-base/core/lib/errors"
import type { SystemPasskeyEnrollment } from "@open-base/core/system/identity/interface/operations/system-passkey-enrollment"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"

type Deps = Readonly<{ enrollments: SystemPasskeyEnrollment }>

type Props = Readonly<{
  accountId: AccountId
  reason: "provisioning" | "reissue" | "recovery"
  issuedByAccountId: AccountId | null
  now: Date
  lifetimeMilliseconds?: number
}>

/**
 * 既存のパスキーIdentityへ招待を発行する。作成直後の登録と、パスキーを失くしたときの再登録に使う。
 * Accountが無効、またはパスキーIdentityが無ければ NotFoundError を返す。
 */
export class IssuePasskeyEnrollment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}

  async execute(props: Props) {
    const target = await this.deps.enrollments.findTarget(props.accountId)

    if (target instanceof Error) {
      return target
    }

    if (target === null) {
      return new NotFoundError("passkey identity not found", "passkey_identity_not_found")
    }

    const prepared = await this.deps.enrollments.prepare({
      accountId: props.accountId,
      identityId: target.identityId,
      reason: props.reason,
      issuedByAccountId: props.issuedByAccountId,
      now: props.now,
      lifetimeMilliseconds: props.lifetimeMilliseconds,
    })

    if (prepared instanceof Error) {
      return prepared
    }

    try {
      const results = await this.c.env.DB.batch([...prepared.statements])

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
}
