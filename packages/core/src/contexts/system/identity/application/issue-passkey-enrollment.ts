import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotFoundError } from "@open-base/core/lib/errors"
import type { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { createPasskeyEnrollmentIssue } from "@open-base/core/system/identity/lib/create-passkey-enrollment-issue"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"

type Deps = Readonly<{ enrollments: SystemPasskeyEnrollmentAdapter }>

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

    const enrollment = await createPasskeyEnrollmentIssue({
      auditEventId: this.c.var.uuid(),
      id: this.c.var.uuid(),
      accountId: props.accountId,
      identityId: target.identityId,
      reason: props.reason,
      issuedByAccountId: props.issuedByAccountId,
      now: props.now,
      lifetimeMilliseconds: props.lifetimeMilliseconds,
    })

    if (enrollment instanceof Error) {
      return enrollment
    }

    const issued = await this.deps.enrollments.issue(enrollment.issue)

    if (issued instanceof Error) {
      return issued
    }

    return Object.freeze({
      token: enrollment.token,
      expiresAt: enrollment.expiresAt,
      identityId: target.identityId,
    })
  }
}
