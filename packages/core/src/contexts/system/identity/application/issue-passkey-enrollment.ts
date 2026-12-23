import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotFoundError } from "@open-base/core/lib/errors"
import type { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { PasskeyEnrollmentEntity } from "@open-base/core/system/identity/domain/entities/passkey-enrollment.entity"

type Deps = Readonly<{ enrollments: SystemPasskeyEnrollmentAdapter }>

type Props = Readonly<{
  accountId: AccountIdValue["value"]
  reason: "provisioning" | "reissue" | "recovery"
  issuedByAccountId: AccountIdValue["value"] | null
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

    const auditEventId = this.c.var.uuid()

    const issue = await PasskeyEnrollmentEntity.issue({
      id: this.c.var.uuid(),
      accountId: props.accountId,
      identityId: target.identityId,
      reason: props.reason,
      issuedByAccountId: props.issuedByAccountId,
      now: props.now,
      lifetimeMilliseconds: props.lifetimeMilliseconds,
    })

    if (issue instanceof Error) {
      return issue
    }

    const audit = issue.enrollment.toAuditEvent(auditEventId)

    if (audit instanceof Error) {
      return audit
    }

    const issued = await this.deps.enrollments.issue(issue.enrollment, audit)

    if (issued instanceof Error) {
      return issued
    }

    return Object.freeze({
      token: issue.token,
      expiresAt: issue.enrollment.expiresAt,
      identityId: target.identityId,
    })
  }
}
